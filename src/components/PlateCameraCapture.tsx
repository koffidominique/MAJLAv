import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, CameraOff, ImageUp, LoaderCircle, ScanLine, Square } from 'lucide-react';
import { recognizePlate } from '../lib/plateOcr';
import { getCameraErrorMessage, requestCameraStream } from '../lib/cameraAccess';

interface Props {
  onPlateDetected: (plate: string) => void;
}

type CaptureState = 'idle' | 'starting' | 'active' | 'processing';

async function readImageFile(file: File): Promise<HTMLCanvasElement> {
  const imageUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('IMAGE_READ_FAILED'));
      image.src = imageUrl;
    });

    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('CANVAS_UNAVAILABLE');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

function captureVideoFrame(video: HTMLVideoElement): HTMLCanvasElement {
  const maxDimension = 1600;
  const scale = Math.min(1, maxDimension / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('CANVAS_UNAVAILABLE');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function PlateCameraCapture({ onPlateDetected }: Props) {
  const [captureState, setCaptureState] = useState<CaptureState>('idle');
  const [cameraError, setCameraError] = useState('');
  const [feedback, setFeedback] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setCaptureState('idle');
  };

  const activateCamera = async () => {
    setCameraError('');
    setFeedback('');
    setCaptureState('starting');

    try {
      // This call is intentionally made directly from the button click so
      // browsers can display the camera permission prompt reliably.
      const stream = await requestCameraStream();
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('VIDEO_ELEMENT_UNAVAILABLE');
      }

      streamRef.current = stream;
      video.srcObject = stream;
      await video.play();
      if (mountedRef.current) setCaptureState('active');
      else {
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    } catch (error) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (mountedRef.current) {
        setCaptureState('idle');
        setCameraError(getCameraErrorMessage(error));
      }
    }
  };

  const recognizeCanvas = async (canvas: HTMLCanvasElement, source: 'camera' | 'file') => {
    setCaptureState('processing');
    setCameraError('');
    setFeedback(source === 'camera' ? 'Lecture de la plaque en cours…' : 'Analyse de la photo en cours…');

    try {
      const plate = await recognizePlate(canvas);
      if (plate) {
        onPlateDetected(plate);
        setFeedback(`Plaque détectée : ${plate}. Vérifiez l’immatriculation avant de continuer.`);
        if (source === 'camera') {
          streamRef.current?.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
          if (videoRef.current) {
            videoRef.current.pause();
            videoRef.current.srcObject = null;
          }
        }
        setCaptureState('idle');
      } else {
        setFeedback('Aucune plaque n’a été reconnue. Rapprochez la plaque, améliorez l’éclairage ou saisissez-la manuellement.');
        setCaptureState(source === 'camera' && streamRef.current ? 'active' : 'idle');
      }
    } catch {
      setFeedback('La reconnaissance automatique est momentanément indisponible. Saisissez la plaque manuellement ou réessayez avec une photo plus nette.');
      setCaptureState(source === 'camera' && streamRef.current ? 'active' : 'idle');
    }
  };

  const capturePlate = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      setFeedback('La caméra démarre encore. Patientez quelques secondes puis réessayez.');
      return;
    }

    try {
      await recognizeCanvas(captureVideoFrame(video), 'camera');
    } catch {
      setFeedback('Impossible de capturer cette image. Réessayez ou importez une photo.');
      setCaptureState('active');
    }
  };

  const handleImageSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (streamRef.current) stopCamera();
    if (!file.type.startsWith('image/')) {
      setFeedback('Sélectionnez un fichier image valide.');
      return;
    }

    setCameraError('');
    try {
      const canvas = await readImageFile(file);
      await recognizeCanvas(canvas, 'file');
    } catch {
      setCaptureState('idle');
      setFeedback('Cette image ne peut pas être lue. Choisissez une autre photo.');
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {captureState === 'active' ? (
          <>
            <button
              type="button"
              onClick={() => void capturePlate()}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800"
            >
              <ScanLine className="h-4 w-4" /> Capturer et lire la plaque
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Square className="h-3.5 w-3.5" /> Arrêter
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={captureState === 'starting' || captureState === 'processing'}
            onClick={() => void activateCamera()}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:cursor-wait disabled:opacity-60"
          >
            {captureState === 'starting' ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
            {captureState === 'starting' ? 'Activation…' : 'Activer la caméra'}
          </button>
        )}

        <button
          type="button"
          disabled={captureState === 'starting' || captureState === 'processing'}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <ImageUp className="h-4 w-4" /> Importer une photo
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(event) => void handleImageSelected(event)}
          className="sr-only"
          aria-label="Importer une photo de la plaque"
        />
      </div>

      {captureState !== 'idle' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
          <video
            ref={videoRef}
            muted
            playsInline
            autoPlay
            className={`aspect-video max-h-64 w-full object-cover ${captureState === 'processing' ? 'hidden' : ''}`}
            aria-label="Aperçu de la caméra pour lire la plaque"
          />
          {captureState === 'starting' && (
            <div className="flex aspect-video items-center justify-center gap-2 text-xs text-white">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Connexion à la caméra…
            </div>
          )}
          {captureState === 'processing' && (
            <div className="flex aspect-video items-center justify-center gap-2 text-xs text-white">
              <LoaderCircle className="h-4 w-4 animate-spin" /> Lecture de l’image…
            </div>
          )}
        </div>
      )}

      {cameraError && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[0.6875rem] leading-relaxed text-amber-800">
          <CameraOff className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{cameraError}</span>
        </div>
      )}
      {feedback && (
        <p role="status" className="rounded-lg bg-slate-50 p-2.5 text-[0.6875rem] leading-relaxed text-slate-600">
          {feedback}
        </p>
      )}
      <p className="text-[0.625rem] leading-relaxed text-slate-400">
        Autorisez l’accès à la caméra lorsque le navigateur le demande. La reconnaissance se fait sur cet appareil ; vérifiez toujours la plaque détectée.
      </p>
    </div>
  );
}
