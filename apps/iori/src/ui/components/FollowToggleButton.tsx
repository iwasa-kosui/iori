import { primaryButtonClass, secondaryButtonClass } from './styles.ts';

type Props = Readonly<{
  following: boolean;
  disabled: boolean;
  onClick: () => unknown;
}>;

export const FollowToggleButton = ({ following, disabled, onClick }: Props) => (
  <button
    type='button'
    onClick={onClick}
    disabled={disabled}
    class={`${following ? secondaryButtonClass : primaryButtonClass} !px-4`}
  >
    {following ? 'フォロー解除' : 'フォロー'}
  </button>
);
