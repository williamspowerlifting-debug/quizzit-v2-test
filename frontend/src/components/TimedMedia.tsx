
import { useEffect, useRef } from "react";
import type { Sentence, VideoSource } from "../types";

let youtubeApiPromise: Promise<void> | null = null;

function loadYouTubeApi(): Promise<void> {
  const w = window as any;
  if (w.YT?.Player) return Promise.resolve();
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const previous = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      if (typeof previous === "function") previous();
      resolve();
    };

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => reject(new Error("YouTube player could not be loaded."));
    document.head.appendChild(script);
  });

  return youtubeApiPromise;
}

function validTiming(sentence: Sentence) {
  return (
    Number.isFinite(sentence.start) &&
    Number.isFinite(sentence.end) &&
    (sentence.end as number) > (sentence.start as number)
  );
}

export function TimedMedia({
  source,
  videoUrl,
  youtubeVideoId,
  sentence,
  autoPlay = true,
  onReady,
  playbackKey,
}: {
  source?: VideoSource | null;
  videoUrl?: string;
  youtubeVideoId?: string | null;
  sentence: Sentence;
  autoPlay?: boolean;
  onReady?: () => void;
  playbackKey?: number;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const youtubeHostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<any>(null);
  const stopTimerRef = useRef<number | null>(null);
  const readinessTimerRef = useRef<number | null>(null);
  const onReadyRef = useRef(onReady);
  const readyReportedRef = useRef(false);

  onReadyRef.current = onReady;

  const isYoutube = source === "youtube" || !!youtubeVideoId;

  function clearStopTimer() {
    if (stopTimerRef.current !== null) {
      window.clearInterval(stopTimerRef.current);
      stopTimerRef.current = null;
    }
  }

  function clearReadinessTimer() {
    if (readinessTimerRef.current !== null) {
      window.clearInterval(readinessTimerRef.current);
      readinessTimerRef.current = null;
    }
  }

  function reportReady() {
    if (readyReportedRef.current) return;
    readyReportedRef.current = true;
    onReadyRef.current?.();
  }

  function startHtml5StopTimer() {
    const v = videoRef.current;
    if (!v || !validTiming(sentence)) return;

    const end = sentence.end as number;

    stopTimerRef.current = window.setInterval(() => {
      if (v.currentTime >= end) {
        v.pause();
        clearStopTimer();
      }
    }, 50);
  }

  function playTimedHtml5() {
    const v = videoRef.current;
    if (!v) return;

    clearStopTimer();

    if (validTiming(sentence)) {
      v.currentTime = sentence.start as number;
    }

    if (!autoPlay) return;

    v.muted = true;

    const promise = v.play();

    if (promise !== undefined) {
      promise.then(() => {
        window.setTimeout(() => {
          if (videoRef.current === v) v.muted = false;
        }, 200);
      }).catch(() => {
        // Browser autoplay can still be blocked. Controls remain available.
      });
    }

    startHtml5StopTimer();
  }

  function startYoutubeStopTimer(player: any) {
    if (!validTiming(sentence)) return;

    const end = sentence.end as number;

    clearStopTimer();

    stopTimerRef.current = window.setInterval(() => {
      try {
        if (player.getCurrentTime() >= end) {
          player.pauseVideo();
          clearStopTimer();
        }
      } catch {
        // Player may be closing.
      }
    }, 75);
  }

  function waitForYoutubeContent(player: any) {
    clearReadinessTimer();

    if (!autoPlay) return;

    const target = validTiming(sentence) ? (sentence.start as number) : 0;

    // A small positive threshold avoids treating an untouched player clock
    // as proof that the video has started.
    const threshold = Math.max(0.35, target - 0.75);

    let previousTime = -1;
    let advancingChecks = 0;

    readinessTimerRef.current = window.setInterval(() => {
      try {
        if (player.getPlayerState() !== 1) {
          previousTime = -1;
          advancingChecks = 0;
          return;
        }

        const currentTime = player.getCurrentTime();

        if (!Number.isFinite(currentTime) || currentTime < threshold) {
          previousTime = currentTime;
          advancingChecks = 0;
          return;
        }

        if (
          previousTime >= 0 &&
          currentTime > previousTime &&
          currentTime - previousTime < 1
        ) {
          advancingChecks += 1;
        } else {
          advancingChecks = 0;
        }

        previousTime = currentTime;

        // Require several consecutive clock advances before revealing text.
        if (advancingChecks >= 2) {
          clearReadinessTimer();
          reportReady();
          startYoutubeStopTimer(player);
        }
      } catch {
        // Player may still be loading or closing.
      }
    }, 150);
  }

  function playTimedYoutube() {
    const player = playerRef.current;
    if (!player) return;

    clearStopTimer();
    clearReadinessTimer();
    readyReportedRef.current = false;

    const start = validTiming(sentence) ? (sentence.start as number) : 0;

    player.seekTo(start, true);

    if (!autoPlay) return;

    player.mute();
    player.playVideo();

    window.setTimeout(() => {
      try {
        player.unMute();
      } catch {
        // Ignore if the player is not ready.
      }
    }, 200);

    waitForYoutubeContent(player);
  }

  useEffect(() => {
    let cancelled = false;

    if (!isYoutube || !youtubeVideoId || !youtubeHostRef.current) return;

    loadYouTubeApi()
      .then(() => {
        if (cancelled || !youtubeHostRef.current) return;

        const YT = (window as any).YT;

        playerRef.current?.destroy?.();

        playerRef.current = new YT.Player(youtubeHostRef.current, {
          videoId: youtubeVideoId,
          playerVars: {
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              playTimedYoutube();
            },
            onError: () => {
              console.error("YouTube video is unavailable or cannot be embedded.");
            },
          },
        });
      })
      .catch(error => {
        console.error("Could not load YouTube player.", error);
      });

    return () => {
      cancelled = true;
      clearStopTimer();
      clearReadinessTimer();

      try {
        playerRef.current?.pauseVideo?.();
      } catch {
        // Ignore during cleanup.
      }

      try {
        playerRef.current?.destroy?.();
      } catch {
        // Ignore during cleanup.
      }

      playerRef.current = null;
    };
    // Player identity is the activity/video, not the sentence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isYoutube, youtubeVideoId]);

  useEffect(() => {
    if (isYoutube) {
      if (playerRef.current) playTimedYoutube();
    } else {
      playTimedHtml5();
    }

    return () => {
      clearStopTimer();
      clearReadinessTimer();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sentence.start, sentence.end, isYoutube, autoPlay, playbackKey]);

  if (isYoutube) {
    return (
      <div className="timed-media timed-media-youtube">
        <div ref={youtubeHostRef} className="video-player" />
      </div>
    );
  }

  return (
    <video
      ref={videoRef}
      className="video-player"
      controls
      playsInline
      preload="metadata"
      src={videoUrl}
      onLoadedMetadata={() => {
        reportReady();
        playTimedHtml5();
      }}
    />
  );
}
