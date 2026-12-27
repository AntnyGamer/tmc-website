import { z } from 'zod';
import { address } from './html.mjs';
import { pageSettingsSchema } from './pages.mjs';
import {fontPath} from './fonts.mjs';
import {maxTeamMembers,articleFonts} from '../editor/components.js';

export const idPattern = /^[\w-]{1,110}$/;
const length = z.string().regex(/^(?:auto|0|(?:[0-9]|[1-9][0-9]{1,3})(?:px|%))$/);
const bounded = z.string().regex(/^(?:0|(?:[0-9]|[1-9][0-9]{1,3})px)$/);
const color = z.string().regex(/^#[a-f0-9]{6}$/i);
export function componentPath(node){
  return node.parents('[data-component]').addBack('[data-component]').toArray().map(element=>element.attribs['data-component']);
}

// Smaller breakpoints inherit visibility unless the editor explicitly overrides it.
// Shared summaries include a component if it and its ancestors are visible together.
export function visibleAtAnySize(document,ids) {
  const changes=ids.map(id=>document?.changes?.[id]).filter(Boolean);
  if(changes.some(change=>change.removed))return false;
  const hidden=new Set();
  for(const size of ['desktop','tablet','mobile']){
    for(const change of changes){
      const value=change.styles?.[size]?.hidden;
      if(value===true)hidden.add(change);
      if(value===false)hidden.delete(change);
    }
    if(!hidden.size)return true;
  }
  return false;
}

const look = z.strictObject({
  expandText:z.boolean().optional(), width: length.optional(), minWidth: length.optional(), maxWidth: length.optional(),
  height: length.optional(), minHeight: length.optional(), maxHeight: length.optional(),
  padding: bounded.optional(), paddingTop: bounded.optional(), paddingBottom: bounded.optional(), paddingLeft: bounded.optional(), paddingRight: bounded.optional(),
  margin: bounded.optional(), marginTop: bounded.optional(), marginBottom: bounded.optional(), marginLeft: bounded.optional(), marginRight: bounded.optional(),
  gap: bounded.optional(),
  color: color.optional(), backgroundColor: color.optional(), fontSize: bounded.optional(),
  borderRadius: bounded.optional(), textAlign: z.enum(['start', 'center', 'end']).optional(),
  fontWeight: z.enum(['400', '500', '600', '700']).optional(),
  fontStyle: z.enum(['normal', 'italic']).optional(),
  textTransform: z.enum(['none', 'uppercase', 'lowercase', 'capitalize']).optional(),
  textDecoration: z.enum(['none', 'underline', 'line-through']).optional(),
  alignSelf: z.enum(['start', 'center', 'end', 'stretch']).optional(),
  justifySelf: z.enum(['start', 'center', 'end', 'stretch']).optional(),
  alignItems: z.enum(['start','center','end','stretch']).optional(),
  justifyContent: z.enum(['start','center','end','space-between','space-around','space-evenly']).optional(),
  order: z.number().int().min(-10).max(20).optional(),
  objectFit: z.enum(['contain', 'cover', 'fill', 'scale-down']).optional(),
  objectPosition: z.string().regex(/^(?:center(?: top| bottom)?|left center|right center|(?:\d{1,2}|100)% (?:\d{1,2}|100)%)$/).optional(),
  position: z.enum(['static','relative','absolute','sticky','fixed']).optional(),
  top: length.optional(), left: length.optional(), right:length.optional(), bottom:length.optional(),
  zIndex: z.number().int().min(-10).max(100).optional(),
  overflow: z.enum(['visible','hidden','clip','auto']).optional(),
  borderWidth: bounded.optional(), borderTopWidth: bounded.optional(), borderBottomWidth: bounded.optional(), borderLeftWidth: bounded.optional(), borderRightWidth: bounded.optional(),
  borderColor: color.optional(), borderStyle: z.enum(['none','solid','dashed','dotted']).optional(),
  boxShadow: z.enum(['none','0 2px 8px #00000022','0 6px 20px #00000033','0 12px 36px #00000040']).optional(),
  opacity: z.number().min(0).max(1).optional(), aspectRatio: z.enum(['auto', '1 / 1', '4 / 3', '16 / 9', '3 / 2']).optional(),
  lineHeight: z.number().min(1).max(3).optional(),
  letterSpacing: z.string().regex(/^(?:0|-?[0-4](?:\.[05])?px)$/).optional(),
  fontFamily: z.union([z.enum(['inherit', 'gloock', 'instrument-sans']),fontPath]).optional(),
  display: z.enum(['block','flex','grid']).optional(),
  flexDirection: z.enum(['row','row-reverse','column','column-reverse']).optional(),
  columns: z.number().int().min(1).max(8).optional(),
  translate: z.string().regex(/^-?\d{1,4}px -?\d{1,4}px$/).optional(),
  hidden: z.boolean().optional()
});
const link = z.string().max(1800).refine(value => address(value, 'https://www.themoralcoalition.org'));
const run = z.strictObject({
  text:z.string().max(10000),
  marks:z.array(z.enum(['strong','em','u','s'])).max(4).optional(),
  href:link.optional()
});
const richText = z.array(run).max(160).refine(runs=>runs.reduce((total,run)=>total+run.text.length,0)<=10000,'Formatted text is too long');
const spacing=z.number().int().min(0).max(120);
const proseRun=run.extend({
  text:z.string().min(1).max(200000),
  fontFamily:z.union([z.enum(Object.keys(articleFonts)),fontPath]).optional(),
  fontSize:z.number().int().min(8).max(144).optional(),
  color:color.optional(),highlight:color.optional(),
  letterSpacing:z.number().min(-4).max(12).optional()
});
const prose=z.array(z.strictObject({
  type:z.enum(['p','h2','h3','h4','blockquote','ul','ol']),
  kind:z.enum(['h2','h3','h4','blockquote']).optional(),
  align:z.enum(['left','center','right','justify']).optional(),
  lineHeight:z.number().min(1).max(3).optional(),
  before:spacing.optional(),after:spacing.optional(),
  runs:z.array(proseRun).max(4000)
})).min(1).max(4000);
const image = z.string().regex(/^\/(?:media|uploads)\/[a-z0-9_~.-]+\.(?:png|avif|gif|jpe?g|svg|webp)$/i);
const teamLabels=z.strictObject({
  founderLabel:z.string().trim().min(1).max(100).optional(),
  regionLabel:z.string().trim().min(1).max(100).optional(),previousLabel:z.string().trim().min(1).max(100).optional(),
  nextLabel:z.string().trim().min(1).max(100).optional(),portraitPrefix:z.string().max(100).optional(),
  slideLabel:z.string().trim().min(1).max(100).optional()
});
const teamMembers = z.array(z.strictObject({
  _id:z.uuid(), title:z.string().trim().min(1).max(120), role:z.string().trim().max(120),
  description:z.string().max(2500), altText:z.string().trim().max(350), photo:image
})).max(maxTeamMembers).refine(rows=>new Set(rows.map(row=>row._id)).size===rows.length,'Team members must have unique IDs.');
const video = z.string().regex(/^\/(?:media|uploads)\/[a-z0-9_~.-]+\.mp4$/i);
const cropBoxSchema=z.strictObject({
  x:z.number().int().min(0).max(95),y:z.number().int().min(0).max(95),
  w:z.number().int().min(5).max(100),h:z.number().int().min(5).max(100),
  fx:z.number().int().min(0).max(100),fy:z.number().int().min(0).max(100)
}).refine(box=>box.x+box.w<=100&&box.y+box.h<=100,'Crop bounds are outside the image.');
export const cropRequest=z.strictObject({source:image,box:cropBoxSchema});
const motion=z.strictObject({
  animation:z.enum(['none','fade','rise','zoom']), trigger:z.enum(['load','scroll']),
  hover:z.enum(['none','lift','dim','zoom']),duration:z.number().int().min(80).max(2000),
  delay:z.number().int().min(0).max(1800)
});
const patch = z.strictObject({
  prose:prose.optional(),
  text: z.string().max(10000).optional(), richText:richText.optional(), href: link.optional(), src: z.union([image,video]).optional(), alt: z.string().max(350).optional(),
  layerName: z.string().trim().min(1).max(100).optional(), locked: z.boolean().optional(), crop:cropRequest.optional(), motion:motion.optional(),
  styles: z.strictObject({ desktop: look.optional(), tablet: look.optional(), mobile: look.optional() }).optional(),
  removed: z.boolean().optional()
});
const fieldSchema=z.strictObject({
  id:z.string().regex(/^field-[a-f0-9-]{36}$/),type:z.enum(['text','email','tel','textarea','select','checkbox']),
  label:z.string().trim().min(1).max(140),required:z.boolean(),placeholder:z.string().max(140).optional(),choices:z.array(z.string().trim().min(1).max(80)).max(20).optional()
}).refine(field=>field.type==='select'?Boolean(field.choices?.length):!field.choices?.length,'Select fields need at least one option.');
export const formConfig=z.strictObject({
  title:z.string().trim().min(1).max(120), destination:z.enum(['inbox','notify']),
  consent:z.string().trim().max(500), success:z.string().trim().min(1).max(300),
  submitLabel:z.string().trim().min(1).max(100).optional(), requiredLabel:z.string().max(100).optional(),
  unavailableText:z.string().trim().min(1).max(300).optional(),
  progressText:z.string().trim().min(1).max(200).optional(),securityError:z.string().trim().min(1).max(300).optional(),
  challengePrompt:z.string().trim().min(1).max(300).optional(),errorText:z.string().max(300).optional(),
  fields:z.array(fieldSchema).min(1).max(20).refine(fields=>new Set(fields.map(field=>field.id)).size===fields.length)
});
const popupConfig=z.strictObject({
  title:z.string().trim().min(1).max(120),text:z.string().max(1800),button:z.string().trim().min(1).max(80),
  trigger:z.enum(['click','delay','scroll']),threshold:z.number().int().min(1).max(95),
  closeLabel:z.string().trim().min(1).max(100).optional(),
  action:z.strictObject({label:z.string().trim().min(1).max(100),href:link}).optional()
});
const galleryConfig=z.strictObject({
  mode:z.enum(['grid','carousel']), viewer:z.enum(['link','lightbox','none']),gap:z.number().int().min(0).max(48),
  ratio:z.enum(['1 / 1','4 / 3','16 / 9']), interval:z.number().int().min(0).max(30).refine(n=>n===0||n>=5),
  previousLabel:z.string().trim().min(1).max(100).optional(),nextLabel:z.string().trim().min(1).max(100).optional(),
  pauseLabel:z.string().trim().min(1).max(100).optional(),playLabel:z.string().trim().min(1).max(100).optional(),
  galleryLabel:z.string().trim().min(1).max(100).optional(),carouselLabel:z.string().trim().min(1).max(100).optional(),
  photoLabel:z.string().trim().min(1).max(100).optional()
});
const block = z.discriminatedUnion('type', [
  z.strictObject({ id: z.string().regex(idPattern), type: z.enum(['heading','paragraph']), text: z.string().max(10000) }),
  z.strictObject({ id: z.string().regex(idPattern), type: z.enum(['link','button']), text: z.string().max(500), href: link }),
  z.strictObject({ id: z.string().regex(idPattern), type: z.literal('image'), src: image, alt: z.string().max(350) }),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('list'),ordered:z.boolean(),items:z.array(z.string().max(350)).max(30)}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('gallery'),
    images:z.array(z.strictObject({src:image,alt:z.string().max(350)})).max(12),display:galleryConfig.optional()}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('popup'),config:popupConfig}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('form'),config:formConfig}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('newsletter'),config:z.strictObject({
    title:z.string().max(120),formLabel:z.string().trim().min(1).max(100), emailLabel:z.string().trim().min(1).max(140), emailPlaceholder:z.string().max(140).optional(),
    consent:z.string().trim().min(1).max(500), privacyLabel:z.string().trim().min(1).max(100),
    privacyHref:link, button:z.string().trim().min(1).max(100),
    unavailable:z.string().trim().min(1).max(300),
    progressText:z.string().trim().min(1).max(200),securityError:z.string().trim().min(1).max(300),
    challengePrompt:z.string().trim().min(1).max(300),errorText:z.string().max(300),successText:z.string().max(300)
  }).partial().optional()}),
  z.strictObject({id:z.string().regex(idPattern),type:z.literal('video'),src:video,alt:z.string().max(350)}),
  z.strictObject({id:z.string().regex(idPattern),type:z.enum(['divider','spacer'])})
]);
const id = z.string().regex(idPattern);
const group = z.strictObject({id, members:z.array(id).min(2).max(50)});
const imported=z.strictObject({source:z.string().max(180).regex(/^[a-z0-9_-]+$/),component:id, count:z.number().int().min(1).max(900)});
const sectionSchema = z.strictObject({
  id, title:z.string().min(1).max(180), blocks:z.array(block).max(50), groups:z.array(group).max(24).optional(),imported:imported.optional()
});
const sections = z.array(sectionSchema).max(60);
function sectionIds(section) {
  if(section.imported){
    if(section.blocks.length||section.groups?.length||!/^new-[a-f0-9-]{36}$/.test(section.id))return null;
    return [section.id,...Array.from({length:section.imported.count-1},(_,index)=>section.id+'-i'+(index+1))];
  }
  const top = new Set(section.blocks.map(item=>item.id));
  for (const group of section.groups ?? []) {
    // Earlier groups can be nested inside later groups, and a layer has only one parent.
    if (top.has(group.id) || new Set(group.members).size !== group.members.length ||
        group.members.some(member=>!top.has(member))) return null;
    for (const member of group.members) top.delete(member);
    top.add(group.id);
  }
  return [section.id, ...section.blocks.map(item=>item.id), ...(section.groups ?? []).map(item=>item.id)];
}
const seo = z.strictObject({ title: z.string().min(1).max(180).optional(), description: z.string().max(450).optional(), indexable: z.boolean().optional() });

export const emptyDocument = () => ({ changes: {}, sections: [], order: [], seo: {} });
export const documentSchema = z.strictObject({
  changes: z.record(z.string().regex(idPattern), patch).refine(value => Object.keys(value).length <= 900),
  sections,
  order: z.array(z.string().regex(idPattern)).max(150).refine(value => new Set(value).size === value.length),
  seo,
  teamMembers:teamMembers.optional(),teamLabels:teamLabels.optional(),
  canvasCopy:z.record(z.string().regex(/^[a-z0-9]+-[a-z0-9]+$/),z.string().max(10000)).refine(value=>Object.keys(value).length<=1500).optional(),
  page: pageSettingsSchema.optional()
}).refine(doc => {
  const ids = doc.sections.flatMap(sectionIds);
  return ids.every(id => id?.startsWith('new-')) && new Set(ids).size === ids.length;
}, 'New components must have unique IDs');

export const templateSchema = z.strictObject({section:z.literal(true),value:sectionSchema,changes:documentSchema.shape.changes,
  canvasText:z.array(z.strictObject({path:z.string().max(1500),source:z.string().max(50000),text:z.string().max(10000)})).max(1500).optional()})
  .refine(({value,changes})=>{
    const ids=sectionIds(value);
    if(!ids||!ids.every(key=>key.startsWith('new-')))return false;
    const keys=new Set(ids);
    return keys.size===ids.length && Object.keys(changes).every(key=>keys.has(key));
  },'The template contains an invalid layer reference.');
