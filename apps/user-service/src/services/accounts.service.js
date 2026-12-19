const crypto = require('node:crypto');
const { AppError } = require('@travel-booking/shared-utils');
const usersRepo = require('../repositories/users.repository');
const accountOpsRepo = require('../repositories/account-operations.repository');
const auditRepo = require('../repositories/audit.repository');

function buildRequestFingerprint({ operationType, callerScope, fullName, email, phone }) {
  // Canonical non-secret payload digest only; NEVER include password or password digest.
  const canonical = JSON.stringify({
    v: 1,
    operation_type: operationType,
    caller_scope: callerScope,
    email,
    full_name: fullName,
    phone: phone ?? null
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest();
}

function buildPublicRegisterScope(normalizedEmail) {
  const emailDigest = crypto.createHash('sha256').update(normalizedEmail, 'utf8').digest('hex');
  return `auth-register:${emailDigest}`;
}

function buildOperatorProvisionScope(adminId) {
  return `admin-provision:${adminId}`;
}

function fingerprintsEqual(storedBuf, computedBuf) {
  if (!Buffer.isBuffer(storedBuf) || !Buffer.isBuffer(computedBuf) || storedBuf.length !== computedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(storedBuf, computedBuf);
}

function createAccountsService({ db, credentialsService }) {
  async function verifyReplay({ existingOp, fingerprint, password }) {
    if (!fingerprintsEqual(existingOp.request_fingerprint, fingerprint)) {
      throw new AppError({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key sudah digunakan untuk payload yang berbeda.',
        statusCode: 409,
        retryable: false
      });
    }

    const userRow = await db.withConnection((conn) =>
      usersRepo.findWithCredentialsById(conn, existingOp.user_id)
    );
    if (!userRow) {
      throw new AppError({
        code: 'INTEGRITY_VIOLATION',
        message: 'Data operasi akun tidak konsisten.',
        statusCode: 500,
        retryable: false
      });
    }

    // Verify supplied password against stored Argon2id hash on replay.
    const passwordMatches = await credentialsService.verifyPassword(userRow.password_hash, password);
    if (!passwordMatches) {
      throw new AppError({
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Idempotency-Key sudah digunakan dengan kredensial yang berbeda.',
        statusCode: 409,
        retryable: false
      });
    }

    return {
      statusCode: 200,
      user: usersRepo.toSafeUserDto(userRow)
    };
  }

  async function createAccountWithIdempotency({
    operationType,
    role,
    callerScope,
    idempotencyKey,
    fullName,
    email,
    password,
    phone,
    actorUserId,
    actorService,
    requestId
  }) {
    const fingerprint = buildRequestFingerprint({
      operationType,
      callerScope,
      fullName,
      email,
      phone
    });

    // Fast path: check existing idempotency receipt before hashing.
    const existingOp = await db.withConnection((conn) =>
      accountOpsRepo.findByTuple(conn, { operationType, callerScope, idempotencyKey })
    );
    if (existingOp) {
      return verifyReplay({ existingOp, fingerprint, password });
    }

    // Compute Argon2id outside DB transaction so no SQL lock is held during hashing.
    const passwordHash = await credentialsService.hashPassword(password);
    const userId = crypto.randomUUID();
    const operationId = crypto.randomUUID();

    try {
      const createdUser = await db.withTransaction(async (conn) => {
        if (operationType === 'PROVISION_OPERATOR') {
          const adminRow = await usersRepo.findByIdForUpdate(conn, actorUserId);
          if (!adminRow || adminRow.status !== 'ACTIVE' || adminRow.role !== 'ADMIN') {
            throw new AppError({
              code: adminRow && adminRow.status !== 'ACTIVE' ? 'ACCOUNT_DISABLED' : 'FORBIDDEN',
              message: 'Akses admin aktif diperlukan.',
              statusCode: 403,
              retryable: false
            });
          }
        }

        const nowUtc = await usersRepo.getDbUtcNow(conn);
        const userRow = await usersRepo.insertUser(conn, {
          id: userId,
          email,
          passwordHash,
          fullName,
          phone,
          role,
          status: 'ACTIVE',
          nowUtc
        });

        await accountOpsRepo.insertOperation(conn, {
          id: operationId,
          operationType,
          callerScope,
          idempotencyKey,
          userId,
          requestFingerprint: fingerprint,
          createdAt: nowUtc
        });

        await auditRepo.insertAuditEvent(conn, {
          action: operationType === 'PROVISION_OPERATOR' ? 'OPERATOR_PROVISIONED' : 'CUSTOMER_REGISTERED',
          resourceType: 'USER',
          resourceId: userId,
          actorUserId: actorUserId || userId,
          actorService,
          requestId,
          details: { role, status: 'ACTIVE', operation_id: operationId },
          createdAt: nowUtc
        });

        return usersRepo.toSafeUserDto(userRow);
      });

      return { statusCode: 201, user: createdUser };
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const racedOp = await db.withConnection((conn) =>
          accountOpsRepo.findByTuple(conn, { operationType, callerScope, idempotencyKey })
        );
        if (racedOp) {
          return verifyReplay({ existingOp: racedOp, fingerprint, password });
        }
        throw new AppError({
          code: 'EMAIL_UNAVAILABLE',
          message: 'Email sudah terdaftar.',
          statusCode: 409,
          retryable: false
        });
      }
      throw err;
    }
  }

  return Object.freeze({
    buildPublicRegisterScope,
    buildOperatorProvisionScope,
    createAccountWithIdempotency
  });
}

module.exports = {
  buildRequestFingerprint,
  buildPublicRegisterScope,
  buildOperatorProvisionScope,
  createAccountsService
};
