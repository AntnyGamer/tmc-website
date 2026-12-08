import { z } from 'zod';
import { address } from './html.mjs';
import { pageSettingsSchema } from './pages.mjs';

export const idPattern = /^[\w-]{1,110}$/;
const length = z.string().regex(/^(?:auto|0|(?:[0-9]|[1-9][0-9]{1,3})(?:px|%))$/);
const bounded = z.string().regex(/^(?:0|(?:[0-9]|[1-9][0-9]{1,3})px)$/);
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
const look = z.strictObject({
  width: length.optional(), minWidth: length.optional(), maxWidth: length.optional(),
  height: length.optional(), minHeight: length.optional(), maxHeight: length.optional(),
  padding: bounded.optional(), margin: bounded.optional(), gap: bounded.optional(),
  color: color.optional(), backgroundColor: color.optional(), fontSize: bounded.optional(),
  borderRadius: bounded.optional(), textAlign: z.enum(['start', 'center', 'end']).optional(),
  fontWeight: z.enum(['400', '500', '600', '700']).optional(),
  alignSelf: z.enum(['start', 'center', 'end', 'stretch']).optional(),
  justifySelf: z.enum(['start', 'center', 'end', 'stretch']).optional(),
  alignItems: z.enum(['start','center','end','stretch']).optional(),
  justifyContent: z.enum(['start','center','end','space-between','space-around','space-evenly']).optional(),
  objectFit: z.enum(['contain', 'cover', 'fill', 'scale-down']).optional(),
  objectPosition: z.enum(['center','center top','center bottom','left center','right center']).optional(),
  position: z.enum(['static','relative','absolute','sticky','fixed']).optional(),
  top: length.optional(), left: length.optional(),
  zIndex: z.number().int().min(-10).max(100).optional(),
  overflow: z.enum(['visible','hidden','clip','auto']).optional(),
  borderWidth: bounded.optional(), borderColor: color.optional(), borderStyle: z.enum(['none','solid','dashed','dotted']).optional(),
  boxShadow: z.enum(['none','0 2px 8px #00000022','0 6px 20px #00000033','0 12px 36px #00000040']).optional(),
  opacity: z.number().min(0).max(1).optional(), aspectRatio: z.enum(['auto', '1 / 1', '4 / 3', '16 / 9', '3 / 2']).optional(),
  lineHeight: z.number().min(1).max(3).optional(),
  letterSpacing: z.string().regex(/^(?:0|-?[0-4](?:\.[05])?px)$/).optional(),
  fontFamily: z.enum(['inherit', 'gloock', 'instrument-sans']).optional(),
  display: z.enum(['block','flex','grid']).optional(),
  flexDirection: z.enum(['row','row-reverse','column','column-reverse']).optional(),
  columns: z.number().int().min(1).max(8).optional(),
  translate: z.string().regex(/^-?\d{1,4}px -?\d{1,4}px$/).optional(),
  hidden: z.boolean().optional()
});
const link = z.string().max(1800).refine(value => address(value, 'https://www.themoralcoalition.org'));
const richText = z.array(z.strictObject({
  text:z.string().max(10000),
  marks:z.array(z.enum(['strong','em','u','s'])).max(4).optional(),
  href:link.optional()
})).max(160).refine(runs=>runs.reduce((total,run)=>total+run.text.length,0)<=10000,'Formatted text is too long');
const image = z.string().regex(/^\/(?:media|uploads)\/[a-z0-9_~.-]+\.(?:png|avif|gif|jpe?g|svg|webp)$/i);
const video = z.string().regex(/^\/(?:media|uploads)\/[a-z0-9_~.-]+\.mp4$/i);
const patch = z.strictObject({
  text: z.string().max(10000).optional(), richText:richText.optional(), href: link.optional(), src: z.union([image,video]).optional(), alt: z.string().max(350).optional(),
  layerName: z.string().trim().min(1).max(100).optional(), locked: z.boolean().optional(),
  styles: z.strictObject({ desktop: look.optional(), tablet: look.optional(), mobile: look.optional() }).optional(),
  removed: z.boolean().optional()
});
const block = z.discriminatedUnion('type', [
  z.strictObject({ id: z.string().regex(idPattern), type: z.enum(['heading','paragraph']), text: z.string().max(10000) }),
  z.strictObject({ id: z.string().regex(idPattern), type: z.enum(['link','button']), text: z.string().max(500), href: link }),
  z.strictObject({ id: z.string().regex(idPattern), type: z.literal('image'), src: image, alt: z.string().max(350) }),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('list'),ordered:z.boolean(),items:z.array(z.string().max(350)).max(30)}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('gallery'),
    images:z.array(z.strictObject({src:image,alt:z.string().max(350)})).max(12)}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('video'),src:video,alt:z.string().max(350)}),
  z.strictObject({id:z.string().regex(idPattern),type:z.enum(['divider','spacer'])})
]);
const sections = z.array(z.strictObject({
  id: z.string().regex(idPattern), title: z.string().min(1).max(180), blocks: z.array(block).max(50)
})).max(60);
const seo = z.strictObject({ title: z.string().min(1).max(180).optional(), description: z.string().max(450).optional(), indexable: z.boolean().optional() });

export const emptyDocument = () => ({ changes: {}, sections: [], order: [], seo: {} });
export const documentSchema = z.strictObject({
  changes: z.record(z.string().regex(idPattern), patch).refine(value => Object.keys(value).length <= 900),
  sections,
  order: z.array(z.string().regex(idPattern)).max(150).refine(value => new Set(value).size === value.length),
  seo,
  page: pageSettingsSchema.optional()
}).refine(doc => {
  const ids = doc.sections.flatMap(section => [section.id, ...section.blocks.map(block => block.id)]);
  return ids.every(id => id.startsWith('new-')) && new Set(ids).size === ids.length;
}, 'New components must have unique IDs');
