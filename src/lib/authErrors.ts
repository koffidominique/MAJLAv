// Auth error messages arrive in English from Supabase Auth. This mapper keeps
// user-facing flows (login, signup, password recovery, email confirmation) in
// French while leaving unknown messages untouched. Pure function: no I/O, no
// Supabase dependency, unit-testable.
const AUTH_ERROR_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /rate.?limit|for security purposes|too many requests|email rate/i,
    'Trop de demandes répétées. Patientez une minute puis réessayez.',
  ],
  [
    /should be different from the old|same password/i,
    'Le nouveau mot de passe doit être différent de l’ancien.',
  ],
  [
    /weak_password|password should be at least|password is too weak/i,
    'Le mot de passe est trop faible : au moins 6 caractères.',
  ],
  [
    /email not confirmed|email_not_confirmed/i,
    'Cette adresse e-mail n’est pas encore confirmée. Vérifiez votre boîte de réception.',
  ],
  [
    /user not found|user_not_found/i,
    'Aucun compte trouvé pour cette adresse e-mail.',
  ],
  [
    /already registered|already been registered|user_already_exists/i,
    'Un compte existe déjà avec cette adresse e-mail.',
  ],
  [
    /invalid login credentials|invalid_credentials/i,
    'E-mail ou mot de passe incorrect.',
  ],
  [
    /auth session missing|session_not_found|refresh_token_not_found|invalid refresh token|otp_expired|token has been revoked|jwt expired|expired|invalid token|token is invalid/i,
    'Le lien de réinitialisation a expiré ou n’est plus valide. Demandez un nouveau lien.',
  ],
  [
    /signup disabled|signups not allowed|disable_signup/i,
    'Les inscriptions sont actuellement désactivées.',
  ],
  [
    /both email and password are required/i,
    'L’adresse e-mail et le mot de passe sont requis.',
  ],
];

/** Translate a raw Supabase Auth error message to French; pass through otherwise. */
export function mapSupabaseAuthError(raw: string): string {
  for (const [pattern, message] of AUTH_ERROR_RULES) {
    if (pattern.test(raw)) return message;
  }
  return raw;
}
