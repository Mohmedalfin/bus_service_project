const { AppError } = require('@travel-booking/shared-utils');
const usersRepo = require('../repositories/users.repository');

function createIdentityService({ db }) {
  async function lookupActiveIdentity({ caller, actorClaims, targetUserId }) {
    return db.withConnection(async (conn) => {
      const checkedAt = await usersRepo.getDbUtcNow(conn);
      const actorRow = await usersRepo.findById(conn, actorClaims.sub);

      if (!actorRow) {
        throw new AppError({
          code: 'FORBIDDEN',
          message: 'Identitas aktor tidak ditemukan.',
          statusCode: 403,
          retryable: false
        });
      }
      if (actorRow.status !== 'ACTIVE') {
        throw new AppError({
          code: 'ACCOUNT_DISABLED',
          message: 'Akun aktor tidak aktif.',
          statusCode: 403,
          retryable: false
        });
      }
      if (actorRow.role !== actorClaims.role) {
        throw new AppError({
          code: 'FORBIDDEN',
          message: 'Role aktor tidak sesuai dengan data terkini.',
          statusCode: 403,
          retryable: false
        });
      }

      // Self lookup: target UUID matches verified actor sub.
      if (targetUserId === actorClaims.sub) {
        return usersRepo.toIdentityInternalDto(actorRow, checkedAt);
      }

      // Cross-target lookup permitted ONLY for transport-service with ACTIVE ADMIN looking up an OPERATOR.
      if (caller !== 'transport-service' || actorRow.role !== 'ADMIN') {
        throw new AppError({
          code: 'FORBIDDEN',
          message: 'Tidak diizinkan membaca identitas pengguna lain.',
          statusCode: 403,
          retryable: false
        });
      }

      const targetRow = await usersRepo.findById(conn, targetUserId);
      if (!targetRow || targetRow.role !== 'OPERATOR') {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Target operator tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }

      return usersRepo.toIdentityInternalDto(targetRow, checkedAt);
    });
  }

  return Object.freeze({ lookupActiveIdentity });
}

module.exports = { createIdentityService };
