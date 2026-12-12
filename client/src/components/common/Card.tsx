import React from 'react';

type CardVariant = 'default' | 'muted' | 'elevated' | 'accent';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  variant?: CardVariant;
  onClick?: () => void;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'bg-bw-surface border-bw-border shadow-bw-card',
  muted: 'bg-bw-muted border-bw-border shadow-none',
  elevated: 'bg-bw-surface border-bw-border shadow-bw-floating',
  accent: 'bg-bw-accent-soft border-teal-200/80 shadow-none',
};

export const Card: React.FC<CardProps> = ({
  children,
  className = '',
  variant = 'default',
  onClick,
}) => {
  return (
    <div
      onClick={onClick}
      className={`rounded-[20px] border p-4 sm:p-5 min-w-0 transition-all ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </div>
  );
};
