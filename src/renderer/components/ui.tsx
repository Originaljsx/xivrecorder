import * as RadixDialog from '@radix-ui/react-dialog';
import * as RadixHoverCard from '@radix-ui/react-hover-card';
import * as RadixLabel from '@radix-ui/react-label';
import * as RadixProgress from '@radix-ui/react-progress';
import * as RadixScrollArea from '@radix-ui/react-scroll-area';
import * as RadixSelect from '@radix-ui/react-select';
import * as RadixSeparator from '@radix-ui/react-separator';
import * as RadixSlider from '@radix-ui/react-slider';
import * as RadixSwitch from '@radix-ui/react-switch';
import * as RadixTabs from '@radix-ui/react-tabs';
import * as RadixToggleGroup from '@radix-ui/react-toggle-group';
import * as RadixTooltip from '@radix-ui/react-tooltip';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { ChevronDown, Dot, ShieldAlert, X } from 'lucide-react';
import {
  forwardRef,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { twMerge } from 'tailwind-merge';

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const POPOVER =
  'z-50 rounded-md border-popover-border ring-1 ring-inset ring-popover-inset bg-popover font-sans text-popover-foreground shadow-md';
const SLIDE_IN =
  'data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2';
const OPENING =
  'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95';
const CLOSING =
  'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95';
const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
const DISABLED = 'disabled:cursor-not-allowed disabled:opacity-50';

const buttonStyle = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-background-higher focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive/90',
        outline:
          'border border-card bg-transparent hover:bg-card hover:text-card-foreground',
        secondary:
          'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'text-card-foreground hover:bg-card hover:text-card-foreground',
      },
      size: {
        default: 'h-10 px-4 py-2',
        xs: 'h-8 rounded-md px-2 py-1 text-xs',
        sm: 'h-9 rounded-md px-3 text-xs',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export const Button = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<'button'> & VariantProps<typeof buttonStyle>
>(({ className, variant, size, ...props }, ref) => (
  <button
    ref={ref}
    className={cn(buttonStyle({ variant, size }), className)}
    {...props}
  />
));
Button.displayName = 'Button';

export const Input = ({
  className,
  ...props
}: ComponentPropsWithoutRef<'input'>) => (
  <input
    className={cn(
      'flex h-10 w-full rounded-md border border-background bg-card px-3 py-2 text-sm ring-offset-primary text-foreground-lighter',
      FOCUS,
      DISABLED,
      className,
    )}
    {...props}
  />
);

export const Label = ({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof RadixLabel.Root>) => (
  <RadixLabel.Root
    className={cn(
      'text-xs font-bold leading-none mb-2 text-foreground-lighter',
      className,
    )}
    {...props}
  />
);

export const Switch = (
  props: ComponentPropsWithoutRef<typeof RadixSwitch.Root>,
) => (
  <RadixSwitch.Root
    className={cn(
      'inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:ring-offset-background data-[state=checked]:bg-primary data-[state=unchecked]:bg-card',
      FOCUS,
      DISABLED,
    )}
    {...props}
  >
    <RadixSwitch.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-background shadow-lg transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0" />
  </RadixSwitch.Root>
);

type TooltipProps = {
  content: ReactNode;
  children: ReactNode;
  side?: 'bottom' | 'left' | 'top' | 'right';
};

export const Tooltip = ({ content, children, side }: TooltipProps) => (
  <RadixTooltip.Root>
    <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
    <RadixTooltip.Portal>
      <RadixTooltip.Content
        side={side}
        sideOffset={8}
        className={cn(
          POPOVER,
          SLIDE_IN,
          CLOSING,
          'max-w-[220px] overflow-hidden px-2 py-1.5 text-[11px] animate-in fade-in-0 zoom-in-95',
        )}
      >
        {content}
      </RadixTooltip.Content>
    </RadixTooltip.Portal>
  </RadixTooltip.Root>
);

export const TooltipProvider = ({ children }: { children: ReactNode }) => (
  <RadixTooltip.Provider delayDuration={750}>{children}</RadixTooltip.Provider>
);

type Option<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
};

type SelectProps<T extends string> = {
  value: T | undefined;
  options: Option<T>[];
  placeholder: string;
  onChange: (value: T) => void;
  onOpenChange?: (open: boolean) => void;
};

export const Select = <T extends string>({
  value,
  options,
  placeholder,
  onChange,
  onOpenChange,
}: SelectProps<T>) => (
  <RadixSelect.Root
    value={value}
    onValueChange={onChange}
    onOpenChange={onOpenChange}
  >
    <RadixSelect.Trigger
      className={cn(
        'flex h-10 w-full items-center justify-between rounded-md border border-background bg-card px-3 py-2 text-foreground-lighter text-sm ring-offset-primary hover:bg-card/80 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 [&>span]:line-clamp-1',
        DISABLED,
      )}
    >
      <RadixSelect.Value placeholder={placeholder} />
      <RadixSelect.Icon asChild>
        <ChevronDown className="h-4 w-4 opacity-50" />
      </RadixSelect.Icon>
    </RadixSelect.Trigger>
    <RadixSelect.Portal>
      <RadixSelect.Content
        position="popper"
        className={cn(
          'relative z-50 max-h-96 min-w-[8rem] overflow-hidden rounded-md border border-popover-border bg-card text-card-foreground shadow-md data-[side=bottom]:translate-y-1 data-[side=top]:-translate-y-1',
          OPENING,
          CLOSING,
          SLIDE_IN,
        )}
      >
        <RadixSelect.Viewport className="p-1 h-[var(--radix-select-trigger-height)] w-full min-w-[var(--radix-select-trigger-width)]">
          {options.map((option) => (
            <RadixSelect.Item
              key={option.value}
              value={option.value}
              className="relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-primary focus:text-accent-foreground"
            >
              <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                <RadixSelect.ItemIndicator>
                  <Dot className="h-8 w-8" />
                </RadixSelect.ItemIndicator>
              </span>
              <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
            </RadixSelect.Item>
          ))}
        </RadixSelect.Viewport>
      </RadixSelect.Content>
    </RadixSelect.Portal>
  </RadixSelect.Root>
);

const TOGGLES = 'flex items-center justify-center rounded-md bg-card border';
const TOGGLE =
  'inline-flex items-center justify-center rounded-md text-xs font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-background-higher focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=on]:bg-primary data-[state=on]:text-primary-foreground flex-grow bg-transparent hover:bg-background/20 hover:text-accent-foreground';

type TogglesProps<T extends string> = {
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  className?: string;
};

/** One of the options is always chosen. */
export const Toggles = <T extends string>({
  value,
  options,
  onChange,
  className = 'border-background',
}: TogglesProps<T>) => (
  <RadixToggleGroup.Root
    type="single"
    value={value}
    className={cn(TOGGLES, className)}
    onValueChange={(chosen: T | '') => chosen && onChange(chosen)}
  >
    {options.map((option) => (
      <RadixToggleGroup.Item
        key={option.value}
        value={option.value}
        disabled={option.disabled}
        className={cn(TOGGLE, 'h-9 px-2.5')}
      >
        {option.label}
      </RadixToggleGroup.Item>
    ))}
  </RadixToggleGroup.Root>
);

type MultiTogglesProps = {
  value: string[];
  options: Option<string>[];
  onChange: (value: string[]) => void;
};

export const MultiToggles = ({
  value,
  options,
  onChange,
}: MultiTogglesProps) => (
  <RadixToggleGroup.Root
    type="multiple"
    value={value}
    className={cn(TOGGLES, 'border-popover-border')}
    onValueChange={onChange}
  >
    {options.map((option) => (
      <RadixToggleGroup.Item
        key={option.value}
        value={option.value}
        className={cn(TOGGLE, 'h-10 w-10 flex-none px-0 tabular-nums')}
      >
        {option.label}
      </RadixToggleGroup.Item>
    ))}
  </RadixToggleGroup.Root>
);

type SliderProps = {
  value: number;
  max: number;
  step?: number;
  /** Shown below the track. */
  marks?: { at: number; icon: ReactNode }[];
  /** Shown above the thumb. */
  format?: (value: number) => string;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  className?: string;
};

export const Slider = ({
  value,
  max,
  step,
  marks = [],
  format = String,
  onChange,
  onCommit,
  className,
}: SliderProps) => (
  <RadixSlider.Root
    className={cn(
      'group relative flex w-full touch-none select-none items-center',
      className,
    )}
    value={[value]}
    max={max}
    step={step}
    onValueChange={([v = 0]) => onChange(v)}
    onValueCommit={([v = 0]) => onCommit?.(v)}
    // The arrow keys skip through the video.
    onKeyDown={(event) => event.preventDefault()}
  >
    <RadixSlider.Track className="relative h-1 w-full grow rounded-full bg-[#5A2F27]">
      <RadixSlider.Range className="absolute h-full bg-primary" />
      {marks.map(({ at, icon }, index) => (
        <span
          key={index}
          className="absolute h-1 w-0.5 bg-white"
          style={{ left: `${(at / max) * 100}%` }}
        >
          <span className="absolute top-2 -translate-x-1/2">{icon}</span>
        </span>
      ))}
    </RadixSlider.Track>
    <RadixSlider.Thumb className="block h-2.5 w-2.5 rounded-full bg-white focus-visible:outline-none hover:bg-primary hover:cursor-pointer">
      <span className="absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 rounded bg-popover px-2 py-1 text-xs text-white group-hover:block">
        {format(value)}
      </span>
    </RadixSlider.Thumb>
  </RadixSlider.Root>
);

export const Progress = ({
  value,
  className,
}: {
  value: number;
  className: string;
}) => (
  <RadixProgress.Root
    className={cn(
      'relative w-full overflow-hidden rounded-full bg-card',
      className,
    )}
  >
    <RadixProgress.Indicator
      className="h-full w-full flex-1 bg-primary transition-all"
      style={{ transform: `translateX(-${100 - value}%)` }}
    />
  </RadixProgress.Root>
);

export const Separator = ({ className }: { className?: string }) => (
  <RadixSeparator.Root
    decorative
    className={cn(
      'shrink-0 bg-foreground opacity-50 h-[1px] w-full',
      className,
    )}
  />
);

export const ScrollArea = ({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) => (
  <RadixScrollArea.Root className={cn('relative overflow-hidden', className)}>
    <RadixScrollArea.Viewport className="h-full w-full rounded-[inherit]">
      {children}
    </RadixScrollArea.Viewport>
    <RadixScrollArea.Scrollbar
      orientation="vertical"
      className="flex touch-none select-none transition-colors h-full w-2 border-l border-l-transparent p-[1px]"
    >
      <RadixScrollArea.Thumb className="relative flex-1 rounded-full bg-popover" />
    </RadixScrollArea.Scrollbar>
    <RadixScrollArea.Corner />
  </RadixScrollArea.Root>
);

export const Tabs = RadixTabs.Root;

export const TabsList = (
  props: ComponentPropsWithoutRef<typeof RadixTabs.List>,
) => (
  <RadixTabs.List
    className="inline-flex h-10 items-center justify-start px-4 py-0 text-foreground border-b border-foreground/60 w-full gap-x-2"
    {...props}
  />
);

export const TabsTrigger = (
  props: ComponentPropsWithoutRef<typeof RadixTabs.Trigger>,
) => (
  <RadixTabs.Trigger
    className={cn(
      'h-[calc(100%+1px)] inline-flex items-center justify-center whitespace-nowrap px-3 py-1.5 text-base font-medium ring-offset-background transition-all data-[state=active]:text-foreground-lighter data-[state=active]:shadow-[0px_-1px_0px_0px_rgba(188,68,32)_inset,0px_1px_0px_0px__rgba(188,68,32)]',
      FOCUS,
    )}
    {...props}
  />
);

export const TabsContent = (
  props: ComponentPropsWithoutRef<typeof RadixTabs.Content>,
) => (
  <RadixTabs.Content
    className={cn('mt-2 ring-offset-background', FOCUS)}
    {...props}
  />
);

type HoverCardProps = {
  trigger: ReactNode;
  children: ReactNode;
  className?: string;
  openDelay?: number;
};

export const HoverCard = ({
  trigger,
  children,
  className,
  openDelay,
}: HoverCardProps) => (
  <RadixHoverCard.Root openDelay={openDelay}>
    <RadixHoverCard.Trigger>
      {trigger}
      {children && (
        <RadixHoverCard.Content
          sideOffset={4}
          className={cn(
            POPOVER,
            OPENING,
            CLOSING,
            SLIDE_IN,
            'w-64 p-4 outline-none',
            className,
          )}
        >
          {children}
        </RadixHoverCard.Content>
      )}
    </RadixHoverCard.Trigger>
  </RadixHoverCard.Root>
);

export const DialogClose = RadixDialog.Close;

type DialogProps = {
  title: string;
  description?: string;
  /** Opens it. */
  trigger: ReactNode;
  children: ReactNode;
  /** Next to Cancel. */
  buttons: ReactNode;
};

export const Dialog = ({
  title,
  description,
  trigger,
  children,
  buttons,
}: DialogProps) => (
  <RadixDialog.Root>
    <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>
    <RadixDialog.Portal>
      <RadixDialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
      <RadixDialog.Content
        className={cn(
          'fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] gap-4 bg-background border-black p-6 shadow-lg duration-200 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%] sm:rounded-lg font-sans',
          OPENING,
          CLOSING,
        )}
      >
        <div className="flex flex-col space-y-1.5 text-center sm:text-left">
          <RadixDialog.Title className="text-lg font-semibold leading-none tracking-tight text-foreground-lighter">
            {title}
          </RadixDialog.Title>
          {description && (
            <RadixDialog.Description className="text-xs text-foreground">
              {description}
            </RadixDialog.Description>
          )}
        </div>
        {children}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2">
          {buttons}
        </div>
        <RadixDialog.Close className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2">
          <X className="h-4 w-4" />
          <span className="sr-only">Close</span>
        </RadixDialog.Close>
      </RadixDialog.Content>
    </RadixDialog.Portal>
  </RadixDialog.Root>
);

export const TextBanner = ({ children }: { children: ReactNode }) => (
  <div className="bg-popover border border-popover w-full text-card-foreground text-sm px-4 py-2 rounded-md flex items-center gap-x-4">
    <ShieldAlert />
    {children}
  </div>
);
