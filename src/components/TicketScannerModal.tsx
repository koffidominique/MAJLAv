import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Camera, CameraOff, CheckCircle2, Play, ReceiptText, Search, Wallet, X } from 'lucide-react';
import jsQR from 'jsqr';
import type { WashTicket } from '../types';
import { findScannedTicket, parseScannerValue, ticketNetAmount } from '../lib/p2';
import { formatFCFA, getTicketStatusLabel } from '../utils/format';
import { recognizePlate } from '../lib/plateOcr';
import { getCameraErrorMessage, requestCameraStream } from '../lib/cameraAccess';

interface Props {
  open: boolean;
  tickets: WashTicket[];
  stationId?: string;
  onClose: () => void;
  onStart: (ticket: WashTicket) => void;
  onComplete: (ticket: WashTicket) => void;
  onPay: (ticket: WashTicket) => void;
  onNewTicket: (plate: string) => void;
}

export function TicketScannerModal({
  open,
  tickets,
  stationId,
  onClose,
  onStart,
  onComplete,
  onPay,
  onNewTicket,
}: Props) {
  const [value, setValue] = useState('');
  const [result, setResult] = useState<WashTicket | null>(null);
  const [error, setError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [readingPlate, setReadingPlate] = useState(false);
  const [ocrMessage, setOcrMessage] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stationTickets = tickets.filter((ticket) => !stationId || ticket.stationId === stationId);

  const lookup = (raw: string) => {
    const input = raw.trim();
    if (!input) return;
    const direct = stationTickets.find(
      (ticket) => ticket.id === input || ticket.ticketNumber.toLowerCase() === input.toLowerCase()
    );
    const parsed = parseScannerValue(input);
    const ticket = direct || (parsed ? findScannedTicket(stationTickets, parsed.value, parsed.kind) : undefined) ||
      findScannedTicket(stationTickets, input, 'plate');
    if (ticket) {
      setResult(ticket);
      setError('');
    } else {
      setResult(null);
      setError('Aucun ticket trouvé. Vérifiez la plaque ou créez un nouveau ticket.');
    }
  };

  const stopCamera = () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setScanning(false);
  };

  const activateCamera = async () => {
    setCameraError('');
    try {
      // Request permissions directly inside the click handler. Some mobile
      // browsers reject getUserMedia calls started later from an effect.
      const stream = await requestCameraStream();
      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((track) => track.stop());
        throw new Error('VIDEO_ELEMENT_UNAVAILABLE');
      }

      streamRef.current = stream;
      video.srcObject = stream;
      setScanning(true);
      await video.play();

      const canvas = document.createElement('canvas');
      canvasRef.current = canvas;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('CANVAS_UNAVAILABLE');

      const scan = () => {
        if (!streamRef.current || !videoRef.current) return;
        const activeVideo = videoRef.current;
        if (activeVideo.readyState >= 2 && activeVideo.videoWidth) {
          canvas.width = activeVideo.videoWidth;
          canvas.height = activeVideo.videoHeight;
          context.drawImage(activeVideo, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
          if (code?.data) {
            lookup(code.data);
            stopCamera();
            return;
          }
        }
        frameRef.current = requestAnimationFrame(scan);
      };

      frameRef.current = requestAnimationFrame(scan);
    } catch (error) {
      stopCamera();
      setCameraError(getCameraErrorMessage(error));
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setValue('');
      setResult(null);
      setError('');
      setCameraError('');
      setOcrMessage('');
      setReadingPlate(false);
    }
    return stopCamera;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !scanning) return;
    let cancelled = false;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const canvas = document.createElement('canvas');
        canvasRef.current = canvas;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        const scan = () => {
          if (cancelled || !videoRef.current || !context) return;
          const video = videoRef.current;
          if (video.readyState >= 2 && video.videoWidth) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
            if (code?.data) {
              lookup(code.data);
              stopCamera();
              return;
            }
          }
          frameRef.current = requestAnimationFrame(scan);
        };
        frameRef.current = requestAnimationFrame(scan);
      } catch {
        if (!cancelled) {
          setCameraError('Caméra indisponible. Saisissez la plaque ou le numéro du ticket.');
          setScanning(false);
        }
      }
    };
    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scanning]);

  const capturePlate = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      setOcrMessage('Activez d’abord la caméra puis placez la plaque bien au centre.');
      return;
    }
    setReadingPlate(true);
    setOcrMessage('Lecture de la plaque en cours…');
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    try {
      const candidate = await recognizePlate(canvas);
      if (candidate) {
        setValue(candidate);
        lookup(candidate);
        setOcrMessage(`Plaque lue : ${candidate}`);
        stopCamera();
      } else {
        setOcrMessage('Plaque non reconnue. Rapprochez-la de la caméra ou saisissez-la ci-dessus.');
      }
    } catch {
      setOcrMessage('OCR indisponible pour le moment. Le QR reste disponible ; vous pouvez saisir la plaque.');
    } finally {
      setReadingPlate(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    lookup(value);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 p-0 sm:p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ y: 35, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 25, opacity: 0 }}
            className="w-full sm:max-w-lg max-h-[94vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl surface-elevated p-5 pb-safe"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-xl font-extrabold text-slate-900">Scan plaque / QR ticket</h2>
                <p className="text-xs text-slate-500 mt-1">Ouvrez, encaissez ou clôturez sans ressaisir le ticket.</p>
              </div>
              <button type="button" onClick={onClose} aria-label="Fermer le scan" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={submit} className="mt-4 flex gap-2">
              <input
                autoFocus
                value={value}
                onChange={(event) => setValue(event.target.value)}
                placeholder="Plaque ou n° de ticket"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-3 text-sm uppercase outline-none focus:border-sky-600"
              />
              <button type="submit" className="btn-primary-elevated rounded-xl px-4 text-white" aria-label="Rechercher">
                <Search className="h-5 w-5" />
              </button>
            </form>

            <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
              <video ref={videoRef} muted playsInline className={`w-full aspect-video object-cover ${scanning ? '' : 'hidden'}`} />
              {!scanning && (
                <div className="flex aspect-video flex-col items-center justify-center gap-3 p-5 text-center text-slate-300">
                  <CameraOff className="h-8 w-8" />
                  <p className="text-xs">{cameraError || 'Activez la caméra pour lire un QR code ou une plaque.'}</p>
                  <button
                    type="button"
                    onClick={() => void activateCamera()}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-bold text-slate-900"
                  >
                    <Camera className="h-4 w-4" /> Activer la caméra
                  </button>
                </div>
              )}
            </div>
            {scanning && (
              <div className="mt-3 text-center">
                <p className="text-xs text-slate-500">QR : présentez-le devant la caméra · Plaque : capturez-la bien à plat.</p>
                <button type="button" disabled={readingPlate} onClick={() => void capturePlate()} className="mt-2 inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-xs font-bold text-sky-800 disabled:opacity-50">
                  <Camera className="h-4 w-4" />{readingPlate ? 'Lecture…' : 'Lire la plaque (OCR)'}
                </button>
              </div>
            )}
            {ocrMessage && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">{ocrMessage}</p>}

            {error && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-800">{error}</p>}
            {!result && !error && (
              <button
                type="button"
                onClick={() => onNewTicket(value || '')}
                className="mt-4 w-full rounded-xl border border-dashed border-sky-300 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800"
              >
                <ReceiptText className="mr-2 inline h-4 w-4" /> Créer un ticket pour « {value || 'cette plaque'} »
              </button>
            )}

            {result && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-black text-slate-900">{result.plateNumber}</p>
                    <p className="text-xs text-slate-500">{result.ticketNumber} · {getTicketStatusLabel(result.status)}</p>
                  </div>
                  <p className="font-extrabold text-sky-700">{formatFCFA(ticketNetAmount(result))}</p>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {result.status === 'waiting' && (
                    <button type="button" onClick={() => onStart(result)} className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-3 py-3 text-sm font-bold text-white">
                      <Play className="h-4 w-4" /> Ouvrir en lavage
                    </button>
                  )}
                  {['washing', 'drying', 'ready'].includes(result.status) && (
                    <button type="button" onClick={() => onComplete(result)} className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-3 text-sm font-bold text-white">
                      <CheckCircle2 className="h-4 w-4" /> Clôturer le lavage
                    </button>
                  )}
                  {!result.paid && result.status !== 'cancelled' && (
                    <button type="button" onClick={() => onPay(result)} className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-3 text-sm font-bold text-emerald-800">
                      <Wallet className="h-4 w-4" /> Encaisser en espèces
                    </button>
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
