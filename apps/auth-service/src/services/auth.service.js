function createAuthService({ userClient, accessTokenService }) {
  async function register({ idempotencyKey, full_name, email, password, phone, context }) {
    const result = await userClient.registerCustomer({
      full_name,
      email,
      password,
      phone,
      idempotency_key: idempotencyKey,
      context
    });

    // PUB-01 never issues an access token on registration.
    return {
      statusCode: result.statusCode,
      user: result.user
    };
  }

  async function login({ email, password, context }) {
    const user = await userClient.verifyCredentials({
      email,
      password,
      context
    });

    const tokenPayload = accessTokenService.issueAccessToken(user);
    return {
      statusCode: 200,
      payload: tokenPayload
    };
  }

  return Object.freeze({
    register,
    login
  });
}

module.exports = { createAuthService };
