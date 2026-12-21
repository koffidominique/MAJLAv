import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { useSeasonalCampaign } from '../hooks/useSeasonalCampaign';
import { useSeasonalPreferences } from '../hooks/useSeasonalPreferences';
import { detectDeviceCapabilities, getParticleCount } from '../device-capabilities';
import { isCampaignWithinWindow } from '../date-helpers';
import type { SeasonalCampaign, SeasonalSurface } from '../types';

interface SeasonalExperienceProps {
  surface?: SeasonalSurface | readonly SeasonalSurface[];
  previewCampaign?: SeasonalCampaign | null;
  previewMode?: boolean;
}

const SESSION_PREFIX = 'majlav-seasonal-experience';

function sessionWasShown(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === 'shown';
  } catch {
    return false;
  }
}

function markSessionShown(key: string) {
  try {
    window.sessionStorage.setItem(key, 'shown');
  } catch {
    // Session storage is optional; this only prevents duplicate welcome effects.
  }
}

export function SeasonalExperience({ surface = 'professional', previewCampaign, previewMode = false }: SeasonalExperienceProps) {
  const targetedSurfaces = typeof surface === 'string' ? [surface] : surface;
  const querySurface = targetedSurfaces.includes('professional') ? 'professional' : 'client';
  const { campaign: liveCampaign } = useSeasonalCampaign(querySurface);
  const { enabled: userEnabled, toggle: toggleUserEffects } = useSeasonalPreferences();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [pageVisible, setPageVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  const [welcomeVisible, setWelcomeVisible] = useState(false);
  const [specialSequenceVisible, setSpecialSequenceVisible] = useState(false);

  const campaign = previewMode ? previewCampaign ?? null : liveCampaign;
  const deviceCapabilities = detectDeviceCapabilities();
  const canShow = Boolean(campaign
    && (previewMode || campaign.targetSurfaces.some((target) => targetedSurfaces.includes(target)))
    && (previewMode || campaign.deviceTargets.includes(deviceCapabilities.surface))
    && (previewMode || isCampaignWithinWindow(campaign)));
  const reducedMotion = prefersReducedMotion || deviceCapabilities.lowPower;
  const particleCount = useMemo(
    () => campaign && canShow ? getParticleCount(campaign, deviceCapabilities, reducedMotion) : 0,
    [campaign, canShow, deviceCapabilities.maxParticles, deviceCapabilities.surface, reducedMotion],
  );
  const particles = useMemo(() => Array.from({ length: particleCount }, (_, index) => ({
    id: index,
    left: `${(index * 37) % 101}%`,
    top: `${(index * 23) % 94}%`,
    duration: `${10 + ((index * 7) % 13)}s`,
    delay: `-${(index * 11) % 20}s`,
    size: `${8 + ((index * 5) % 11)}px`,
    opacity: 0.3 + ((index * 3) % 5) * 0.1,
    drift: `${(index % 2 ? 1 : -1) * (8 + (index % 17))}px`,
  })), [particleCount]);

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  useEffect(() => {
    setWelcomeVisible(false);
    setSpecialSequenceVisible(false);
    if (!campaign || !canShow) return undefined;

    if (previewMode) {
      setWelcomeVisible(true);
      setSpecialSequenceVisible(campaign.eventType === 'new_year' && campaign.settings.newYearSequence.enabled);
      return undefined;
    }

    if (campaign.settings.welcomeMessage) {
      const welcomeKey = `${SESSION_PREFIX}:welcome:${campaign.slug}:${campaign.startAt}`;
      if (!sessionWasShown(welcomeKey)) {
        markSessionShown(welcomeKey);
        setWelcomeVisible(true);
        const sequence = campaign.eventType === 'new_year' ? campaign.settings.newYearSequence : null;
        const sequenceStart = sequence?.enabled ? Date.parse(sequence.startAt) : Number.POSITIVE_INFINITY;
        const sequenceActive = sequenceStart <= Date.now() && Date.now() < sequenceStart + sequence!.durationSeconds * 1000;
        const durationSeconds = sequenceActive ? Math.max(campaign.settings.welcomeDurationSeconds, sequence!.durationSeconds) : campaign.settings.welcomeDurationSeconds;
        const timeoutId = window.setTimeout(() => setWelcomeVisible(false), durationSeconds * 1000);
        return () => window.clearTimeout(timeoutId);
      }
    }
    return undefined;
  }, [campaign, canShow, previewMode]);

  useEffect(() => {
    setSpecialSequenceVisible(false);
    if (previewMode || !campaign || !canShow || campaign.eventType !== 'new_year') return undefined;
    const sequence = campaign.settings.newYearSequence;
    if (!sequence.enabled) return undefined;

    const sequenceKey = `${SESSION_PREFIX}:sequence:${campaign.slug}:${sequence.startAt}`;
    if (sequence.oncePerSession && sessionWasShown(sequenceKey)) return undefined;
    const startAt = Date.parse(sequence.startAt);
    if (!Number.isFinite(startAt)) return undefined;
    const durationMs = Math.max(3, Math.min(30, sequence.durationSeconds)) * 1000;
    const now = Date.now();
    const startSequence = () => {
      if (sequence.oncePerSession) markSessionShown(sequenceKey);
      setSpecialSequenceVisible(true);
      setWelcomeVisible(true);
      const timeoutId = window.setTimeout(() => {
        setSpecialSequenceVisible(false);
        setWelcomeVisible(false);
      }, durationMs);
      return timeoutId;
    };

    if (startAt <= now && now < startAt + durationMs) {
      const timeoutId = startSequence();
      return () => window.clearTimeout(timeoutId);
    }
    if (startAt > now) {
      let hideTimeoutId: number | undefined;
      const startTimeoutId = window.setTimeout(() => {
        if (sequence.oncePerSession) markSessionShown(sequenceKey);
        setSpecialSequenceVisible(true);
        setWelcomeVisible(true);
        hideTimeoutId = window.setTimeout(() => {
          setSpecialSequenceVisible(false);
          setWelcomeVisible(false);
        }, durationMs);
      }, Math.min(startAt - now, 2_147_000_000));
      return () => {
        window.clearTimeout(startTimeoutId);
        if (hideTimeoutId !== undefined) window.clearTimeout(hideTimeoutId);
      };
    }
    return undefined;
  }, [campaign, canShow, previewMode]);

  if (!canShow || !campaign) return null;
  const effectsVisible = userEnabled || previewMode;
  const showCelebration = previewMode || specialSequenceVisible;
  const message = campaign.settings.welcomeMessage;

  return (
    <div
      className={`seasonal-experience-layer${previewMode ? ' seasonal-preview-layer' : ''}${pageVisible ? '' : ' seasonal-paused'}${reducedMotion ? ' seasonal-reduced-motion' : ''}`}
      data-seasonal-event={campaign.eventType}
    >
      {effectsVisible && (
        <div className="seasonal-effects" aria-hidden="true">
          {campaign.settings.snowEnabled && particles.map((particle) => (
            <span
              className="seasonal-snowflake"
              key={`snow-${particle.id}`}
              style={{
                left: particle.left,
                top: particle.top,
                animationDuration: `${Number.parseFloat(particle.duration) / campaign.settings.fallSpeed}s`,
                animationDelay: particle.delay,
                fontSize: particle.size,
                opacity: particle.opacity,
                '--seasonal-drift': particle.drift,
              } as CSSProperties & { '--seasonal-drift': string }}
            >
              ❄
            </span>
          ))}
          {campaign.settings.lightsEnabled && <div className="seasonal-light-glow" />}
          {campaign.eventType === 'new_year' && campaign.settings.confettiEnabled && particles.slice(0, Math.min(14, particleCount)).map((particle) => (
            <i
              className="seasonal-confetti"
              key={`confetti-${particle.id}`}
              style={{ left: particle.left, animationDelay: particle.delay, animationDuration: particle.duration }}
            />
          ))}
          {campaign.eventType === 'new_year' && campaign.settings.fireworksEnabled && showCelebration && (
            <div className="seasonal-fireworks" aria-hidden="true">
              <span className="seasonal-firework seasonal-firework-one" />
              <span className="seasonal-firework seasonal-firework-two" />
              <span className="seasonal-firework seasonal-firework-three" />
            </div>
          )}
        </div>
      )}

      {!previewMode && (
        <div className="seasonal-controls">
          <button
            type="button"
            className="seasonal-effects-toggle"
            onClick={toggleUserEffects}
            aria-label={userEnabled ? 'Masquer les effets festifs' : 'Réactiver les effets festifs'}
            title={userEnabled ? 'Masquer les effets festifs' : 'Réactiver les effets festifs'}
            aria-pressed={userEnabled}
          >
            {userEnabled ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            <span>{userEnabled ? 'Effets' : 'Effets masqués'}</span>
          </button>
        </div>
      )}

      {welcomeVisible && message && (
        <div className="seasonal-welcome" aria-hidden="false" role="status">
          <div className="seasonal-welcome-card">
            <button type="button" className="seasonal-welcome-close" onClick={() => setWelcomeVisible(false)} aria-label="Fermer le message festif">
              <X size={16} aria-hidden="true" />
            </button>
            {campaign.eventType === 'new_year' && <strong className="seasonal-year">2027</strong>}
            <p>{message}</p>
          </div>
        </div>
      )}

      {showCelebration && campaign.eventType === 'new_year' && (
        <span className="seasonal-celebration-label" aria-hidden="true">2027</span>
      )}
    </div>
  );
}
