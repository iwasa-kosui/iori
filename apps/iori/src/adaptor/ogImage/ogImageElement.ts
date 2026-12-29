export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

const TITLE_LINE_HEIGHT = 1.4;

// 入りきらない分は lineClamp が末尾を省略する。行数はカードの高さに収まる最大
const titleStyleOf = (length: number) =>
  length <= 40
    ? { fontSize: 56, lineClamp: 4 }
    : length <= 90
    ? { fontSize: 44, lineClamp: 5 }
    : { fontSize: 36, lineClamp: 6 };

export const buildOgImageElement = (title: string, siteName: string) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const element: any = {
    type: 'div',
    props: {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        padding: 56,
        backgroundColor: '#f5f0e7',
        backgroundImage: 'linear-gradient(225deg, #f4dccb 0%, #f5f0e7 45%)',
      },
      children: {
        type: 'div',
        props: {
          style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '100%',
            height: '100%',
            padding: '56px 64px',
            borderRadius: 32,
            backgroundColor: '#fffcf8',
            boxShadow: '0 6px 20px rgba(90, 50, 30, 0.08)',
          },
          children: [
            {
              type: 'div',
              props: {
                style: {
                  display: 'block',
                  ...titleStyleOf([...title].length),
                  fontWeight: 700,
                  color: '#3b302a',
                  lineHeight: TITLE_LINE_HEIGHT,
                  wordBreak: 'break-word',
                },
                children: title,
              },
            },
            {
              type: 'div',
              props: {
                style: { display: 'flex', fontSize: 28, color: '#75675d' },
                children: siteName,
              },
            },
          ],
        },
      },
    },
  };

  return element;
};

export const createOgImageSatoriOptions = (fontData: ArrayBuffer) => ({
  width: OG_IMAGE_WIDTH,
  height: OG_IMAGE_HEIGHT,
  fonts: [{ name: 'Noto Sans JP', data: fontData, weight: 700 as const, style: 'normal' as const }],
});
