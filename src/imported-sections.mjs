import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {layoutMarker,orderedSectionComponents} from '../editor/components.js';

const aliases=JSON.parse(readFileSync(new URL('../content/style-aliases.json',import.meta.url),'utf8'));
const sourceStyles=new Map();
const scopedStyles=new Map();
const selectors=/([.#])([a-zA-Z_][\w-]*)/g;
const referenceAttributes=['for','aria-controls','aria-describedby','aria-labelledby','aria-details','aria-owns','list','form','headers'];
const insideId=id=>id.replace(/^new-/,'copy-');

function sectionStyles(source,component,classes,ids) {
  const cacheKey=source+'|'+component;
  if(scopedStyles.has(cacheKey))return scopedStyles.get(cacheKey);
  const style=Object.hasOwn(aliases,source)?aliases[source]:source;
  let original=sourceStyles.get(style);
  if(!original){
    original=postcss.parse(readFileSync(new URL('../content/styles/'+style+'.css',import.meta.url),'utf8'));
    if(sourceStyles.size>=4)sourceStyles.delete(sourceStyles.keys().next().value);
    sourceStyles.set(style,original);
  }
  // Retain the original media queries and selector specificity. Scope rules that
  // address imported component tokens to the new instance without importing site-wide rules.
  const scoped=original.clone();
  scoped.walkRules(rule=>{
    rule.selectors=rule.selectors.flatMap(selector=>{
      let matched=false;
      const result=selector.replace(selectors,(token,kind,name)=>{
        if(kind==='#'&&ids.has(name)){matched=true;return '#__INSTANCE__-'+name;}
        if(kind==='.'&&classes.has(name)){matched=true;return token+':where([data-import-owner="__INSTANCE__"])';}
        return token;
      });
      return matched?[result]:[];
    });
    if(!rule.selector)rule.remove();
  });
  let removed;
  do {
    removed=false;
    scoped.walk(node=>{
      if(node.type==='comment'||node.type==='atrule'&&(!node.nodes?.length||node.name.endsWith('keyframes'))){
        node.remove();
        removed=true;
      }
    });
  } while(removed);
  const result=scoped.toString();
  if(scopedStyles.size>=40)scopedStyles.delete(scopedStyles.keys().next().value);
  scopedStyles.set(cacheKey,result);
  return result;
}

export function namespaceAnchors($,root,id, widget=false) {
  const nodes=widget?root.find('[id]'):root.find('[id]').addBack('[id]');
  const ids=new Map();
  for(const element of nodes) {
    const node=$(element),old=node.attr('id');
    if(old.startsWith(id+'-'))continue;
    ids.set(old,id+'-'+old);
    node.attr('id',id+'-'+old);
    node.attr('data-import-original-id',old);
  }
  root.find('*').addBack().each((_,element)=>{
    const node=$(element);
    for(const name of referenceAttributes) {
      const value=node.attr(name);
      if(value)node.attr(name,value.split(/\s+/).map(ref=>ids.get(ref)??ref).join(' '));
    }
    for(const name of ['href','xlink:href']){
      const value=node.attr(name);
      if(value?.startsWith('#')&&ids.has(value.slice(1)))node.attr(name,'#'+ids.get(value.slice(1)));
    }
    for(const [name,value] of Object.entries(element.attribs??{})) {
      if(value.includes('url(#'))node.attr(name,value.replace(/url\(#([^)]+)\)/g,(ref,key)=>ids.has(key)?'url(#'+ids.get(key)+')':ref));
    }
  });
}

export function cloneImported({$, source, component, sourceRoot, sourceRegistry, registry, section, mount}) {
  const root=sourceRoot.clone();
  const id=insideId(section.id);
  const all=orderedSectionComponents(root.find('[data-component]').addBack('[data-component]').toArray(),node=>Object.hasOwn(node.attribs,layoutMarker));
  const legacy=all.filter(node=>!Object.hasOwn(node.attribs,layoutMarker));
  const nodes=section.imported.count===legacy.length?legacy:all;
  if(nodes.length!==section.imported.count)throw Error('The imported section source changed. Make a new copy.');
  if(nodes===legacy)for(const node of all.slice(legacy.length))$(node).removeAttr('data-component');
  const classes=new Set();
  const ids=new Set(root.find('[id]').addBack('[id]').toArray().map(node=>node.attribs.id));
  root.find('[class]').addBack('[class]').each((_,node)=>{
    for(const token of node.attribs.class.split(/\s+/))if(token.startsWith('comp-'))classes.add(token);
  });
  const css=sectionStyles(source,component,classes,ids).replaceAll('__INSTANCE__',id);
  namespaceAnchors($,root,id);
  root.find('*').addBack().attr('data-import-owner',id);
  root.attr({'data-page-section':section.id,'data-import-instance':id,'data-import-source':source,
    'data-import-component':component});
  const identities=new Map(nodes.map((node,index)=>[node.attribs['data-component'],index?section.id+'-i'+index:section.id]));
  const keys=[];
  nodes.forEach((node,index)=>{
    const element=$(node), original=element.attr('data-component'), info=sourceRegistry.get(original);
    const key=index?section.id+'-i'+index:section.id;
    keys.push(original);
    let sourceParent=info.parent;
    while(sourceParent&&!identities.has(sourceParent))sourceParent=sourceRegistry.get(sourceParent)?.parent;
    const parent=identities.get(sourceParent)??null;
    element.attr('data-component',key);
    registry.set(key,{...info,id:key,parent,element});
  });
  mount?.append(root);
  return {root,css,keys};
}
