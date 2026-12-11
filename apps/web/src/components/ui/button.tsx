import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

const variants = cva('ui-button', { variants: { variant: { default: 'ui-button-default', ghost: 'ui-button-ghost' } }, defaultVariants: { variant: 'default' } });
export const Button = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof variants> & { asChild?: boolean }>(
  ({ className, variant, asChild = false, type = 'button', ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return <Comp type={type} className={twMerge(clsx(variants({ variant }), className))} ref={ref} {...props} />;
  },
);
Button.displayName = 'Button';
