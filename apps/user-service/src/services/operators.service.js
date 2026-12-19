const { AppError } = require('@travel-booking/shared-utils');
const usersRepo = require('../repositories/users.repository');
const auditRepo = require('../repositories/audit.repository');

function createOperatorsService({ db, accountsService }) {
  async function provisionOperator({ adminId, idempotencyKey, payload, requestId }) {
    return accountsService.createAccountWithIdempotency({
      operationType: 'PROVISION_OPERATOR',
      role: 'OPERATOR',
      callerScope: accountsService.buildOperatorProvisionScope(adminId),
      idempotencyKey,
      fullName: payload.fullName,
      email: payload.email,
      password: payload.password,
      phone: payload.phone,
      actorUserId: adminId,
      actorService: 'user-service',
      requestId
    });
  }

  async function listOperators({ page, limit, offset, status }) {
    const rows = await db.withConnection((conn) =>
      usersRepo.listOperators(conn, { status, limit, offset })
    );
    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: sliced.map(usersRepo.toSafeUserDto),
      pagination: { page, limit, has_more: hasMore }
    };
  }

  async function updateOperatorStatus({ adminId, targetId, nextStatus, requestId }) {
    return db.withTransaction(async (conn) => {
      // Lock actor and target rows in deterministic sorted UUID order.
      const locked = await usersRepo.findByIdsForUpdate(conn, [adminId, targetId]);
      const adminRow = locked.get(adminId);
      if (!adminRow || adminRow.status !== 'ACTIVE' || adminRow.role !== 'ADMIN') {
        throw new AppError({
          code: adminRow && adminRow.status !== 'ACTIVE' ? 'ACCOUNT_DISABLED' : 'FORBIDDEN',
          message: 'Akses admin aktif diperlukan.',
          statusCode: 403,
          retryable: false
        });
      }

      const targetRow = locked.get(targetId);
      if (!targetRow || targetRow.role !== 'OPERATOR') {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Operator tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      if (targetRow.status === nextStatus) {
        return usersRepo.toSafeUserDto(targetRow);
      }

      const nowUtc = await usersRepo.getDbUtcNow(conn);
      const disabledAt = nextStatus === 'DISABLED' ? nowUtc : null;
      const updated = await usersRepo.updateStatus(conn, {
        id: targetId,
        status: nextStatus,
        disabledAt,
        nowUtc
      });

      await auditRepo.insertAuditEvent(conn, {
        action: 'OPERATOR_STATUS_CHANGED',
        resourceType: 'USER',
        resourceId: targetId,
        actorUserId: adminId,
        actorService: 'user-service',
        requestId,
        details: { from_status: targetRow.status, to_status: nextStatus },
        createdAt: nowUtc
      });

      return usersRepo.toSafeUserDto(updated);
    });
  }

  return Object.freeze({
    provisionOperator,
    listOperators,
    updateOperatorStatus
  });
}

module.exports = { createOperatorsService };
