const REAR_CAMERA_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: 'environment' },
  width: { ideal: 1280 },
  height: { ideal: 720 },
};

/**
 * Requests the camera only from an explicit user action.
 * A generic video constraint is used as a fallback when a rear camera
 * cannot satisfy the preferred constraints (desktop webcams, older phones).
 */
export async function requestCameraStream(): Promise<MediaStream> {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    throw new Error('CAMERA_INSECURE_CONTEXT');
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('CAMERA_UNSUPPORTED');
  }

  try {
    return await navigator.mediaDevices.getUserMedia({
      video: REAR_CAMERA_CONSTRAINTS,
      audio: false,
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : '';

    if (!['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError'].includes(name)) {
      throw error;
    }

    return navigator.mediaDevices.getUserMedia({
      video: true,
      audio: false,
    });
  }
}

/** Converts browser camera errors into actionable French guidance. */
export function getCameraErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  const code = error instanceof Error ? error.message : '';

  if (code === 'CAMERA_INSECURE_CONTEXT') {
    return 'La caméra nécessite une connexion sécurisée HTTPS. Ouvrez MAJLAv depuis son adresse HTTPS ou depuis localhost.';
  }
  if (code === 'CAMERA_UNSUPPORTED') {
    return 'Ce navigateur ne donne pas accès à la caméra. Utilisez un navigateur récent ou importez une photo de la plaque.';
  }

  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'Accès à la caméra refusé. Autorisez la caméra pour MAJLAv dans les paramètres du navigateur, puis réessayez.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Aucune caméra disponible n’a été détectée sur cet appareil.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'La caméra est déjà utilisée par une autre application ou est momentanément inaccessible. Fermez les autres applications qui l’utilisent.';
    case 'OverconstrainedError':
      return 'La caméra ne prend pas en charge les réglages demandés. Essayez une autre caméra ou importez une photo.';
    case 'AbortError':
      return 'L’ouverture de la caméra a été interrompue. Réessayez.';
    case 'TypeError':
      return 'La caméra est inaccessible dans ce navigateur ou dans ce contexte. Vérifiez que MAJLAv est ouvert en HTTPS.';
    default:
      return 'Impossible d’activer la caméra. Vérifiez les autorisations du navigateur ou utilisez l’importation d’une photo.';
  }
}
