type Props = Readonly<{ url: string }>;

export const ProfileBanner = ({ url }: Props) => (
  <a href={url} target='_blank' rel='noopener noreferrer' class='mb-3 block'>
    <img src={url} alt='ヘッダー画像' class='h-36 w-full rounded-md object-cover sm:h-52' />
  </a>
);
