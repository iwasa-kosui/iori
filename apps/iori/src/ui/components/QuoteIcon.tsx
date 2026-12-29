import { NavIcon } from './NavIcon.tsx';

export const QuoteIcon = ({ class: className = 'h-[19px] w-[19px]' }: Readonly<{ class?: string }>) => (
  <NavIcon paths={['M4 17c4-.5 6-3.5 6-10H4v6h5M14 17c4-.5 6-3.5 6-10h-6v6h5']} class={className} />
);
