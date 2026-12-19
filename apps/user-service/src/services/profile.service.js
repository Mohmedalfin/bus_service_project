const { AppError } = require('@travel-booking/shared-utils');
const usersRepo = require('../repositories/users.repository');
const auditRepo = require('../repositories/audit.repository');

function createProfileService({ db }) {
  async function getOwnProfile(actorId) {
    const row = await db.withConnection((conn) => usersRepo.findById(conn, actorId));
    if (!row) {
      throw new AppError({
        code: 'NOT_FOUND',
        message: 'Profil pengguna tidak ditemukan.',
        statusCode: 404,
        retryable: false
      });
    }
    return usersRepo.toSafeUserDto(row);
  }

  async function updateOwnProfile({ actorId, actorRole, patch, requestId }) {
    return db.withTransaction(async (conn) => {
      const current = await usersRepo.findByIdForUpdate(conn, actorId);
      if (!current) {
        throw new AppError({
          code: 'NOT_FOUND',
          message: 'Profil pengguna tidak ditemukan.',
          statusCode: 404,
          retryable: false
        });
      }
      if (current.status !== 'ACTIVE') {
        throw new AppError({
          code: 'ACCOUNT_DISABLED',
          message: 'Akun tidak aktif.',
          statusCode: 403,
          retryable: false
        });
      }
      if (current.role !== actorRole) {
        throw new AppError({
          code: 'FORBIDDEN',
          message: 'Role akun telah berubah.',
          statusCode: 403,
          retryable: false
        });
      }

      const nextFullName = patch.fullName !== undefined ? patch.fullName : current.full_name;
      const nextPhone = patch.phone !== undefined ? patch.phone : current.phone;

      const changedFields = [];
      if (nextFullName !== current.full_name) {
        changedFields.push('full_name');
      }
      if (nextPhone !== current.phone) {
        changedFields.push('phone');
      }

      if (changedFields.length === 0) {
        return usersRepo.toSafeUserDto(current);
      }

      const nowUtc = await usersRepo.getDbUtcNow(conn);
      const updated = await usersRepo.updateProfile(conn, {
        id: actorId,
        fullName: nextFullName,
        phone: nextPhone,
        nowUtc
      });

      await auditRepo.insertAuditEvent(conn, {
        action: 'PROFILE_UPDATED',
        resourceType: 'USER',
        resourceId: actorId,
        actorUserId: actorId,
        actorService: 'user-service',
        requestId,
        details: { changed_fields: changedFields },
        createdAt: nowUtc
      });

      return usersRepo.toSafeUserDto(updated);
    });
  }

  return Object.freeze({
    getOwnProfile,
    updateOwnProfile
  });
}

module.exports = { createProfileService };
