import { getCollection } from 'astro:content';
import { readFile } from 'node:fs/promises';
import satori from 'satori';
import sharp from 'sharp';
import { decompress } from 'wawoff2';

const SECTIONS = { guide: 'Guide', examples: 'Example', reference: 'Reference' };

export async function getStaticPaths() {
  const pages = (await getCollection('docs')).map(({ id, data }) => ({ params: { slug: id }, props: { title: data.title, section: SECTIONS[id.split('/')[0]] } }));
  return [
    { params: { slug: 'home' }, props: { title: 'A spreadsheet you can read' } },
    { params: { slug: 'demo' }, props: { title: 'Try it in your browser', section: 'Demo' } },
    ...pages,
  ];
}

const font = async (name, weight) => ({ name, weight, style: 'normal', data: Buffer.from(await decompress(await readFile(`node_modules/@fontsource/${name}/files/${name}-latin-${weight}-normal.woff2`))) });
const fonts = Promise.all([font('petrona', 600), font('source-sans-3', 400), font('source-sans-3', 600)]);
const box = (style, ...children) => ({ type: 'div', props: { style: { display: 'flex', ...style }, children } });

/** The picture that shows when someone shares a page. */
export async function GET({ props: { title, section } }) {
  const line = (source, result) => box({ alignItems: 'center', marginTop: 10 }, box({ marginRight: 18 }, source), box({ padding: '2px 14px', borderRadius: 8, background: '#B5DECC', fontWeight: 600 }, result));
  const picture = box({ flexDirection: 'column', width: '100%', height: '100%', background: '#FFFCF9', color: '#34454C', fontFamily: 'source-sans-3' },
    box({ flexDirection: 'column', flexGrow: 1, justifyContent: 'center', padding: '0 80px' },
      box({ color: '#AE5224', fontSize: 34, fontWeight: 600 }, section ?? 'A text editor that calculates'),
      box({ marginTop: 10, fontFamily: 'petrona', fontSize: title.length > 34 ? 78 : 98, fontWeight: 600, lineHeight: 1.02, letterSpacing: -2, textWrap: 'balance' }, title)),
    box({ justifyContent: 'space-between', alignItems: 'flex-end', padding: '34px 80px 40px', background: '#B5DECC' },
      box({ alignItems: 'center', fontFamily: 'petrona', fontSize: 44, fontWeight: 600 }, 'Calcdown'),
      box({ flexDirection: 'column', padding: '12px 28px 22px', background: '#fff', fontSize: 30 }, line('€250 + 21%', '€302.50'))));
  const svg = await satori(picture, { width: 1200, height: 630, fonts: await fonts });
  return new Response(await sharp(Buffer.from(svg)).png({ palette: true }).toBuffer(), { headers: { 'Content-Type': 'image/png' } });
}
