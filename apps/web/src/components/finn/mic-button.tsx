'use client';

import { Mic, Square, Loader2 } from 'lucide-react';
import { cn } from '@flowfinance/ui';

export function MicButton({
  isRecording,
  isProcessing,
  onClick,
}: {
  isRecording: boolean;
  isProcessing: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isProcessing}
      aria-label={isRecording ? 'Detener grabación' : 'Grabar nota de voz'}
      className={cn(
        'inline-flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-md border transition-all duration-150 active:scale-90 disabled:pointer-events-none disabled:opacity-50',
        isRecording
          ? 'animate-pulse border-destructive bg-destructive text-destructive-foreground'
          : 'border-border bg-transparent hover:bg-card',
      )}
    >
      {isProcessing ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isRecording ? (
        <Square className="h-4 w-4" />
      ) : (
        <Mic className="h-4 w-4" />
      )}
    </button>
  );
}
