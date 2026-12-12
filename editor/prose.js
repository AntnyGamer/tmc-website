import {escape,fontAlias,isFont,safeLink} from './components.js';
// Only these values cross the boundary between editable content and HTML.
export const articleFonts={
  'instrument-sans':'Instrument Sans',gloock:'Gloock','ibm-plex-sans':'IBM Plex Sans',
  'wix-madefor-display-v2':'Wix Madefor Display','system-ui':'System'
};
export function lineStyle({align,lineHeight,before,after}){
  return (align?'text-align:'+align+';':'')+(lineHeight?'line-height:'+lineHeight+';':'')+
    (before!=null?'margin-top:'+before+'px;':'')+(after!=null?'margin-bottom:'+after+'px;':'');
}
export const inlineStyles={
  fontFamily:value=>'font-family:'+(isFont(value)?fontAlias(value):value),
  fontSize:value=>'font-size:'+value+'px',
  color:value=>'color:'+value,
  highlight:value=>'background-color:'+value,
  letterSpacing:value=>'letter-spacing:'+value+'px'
};

// Build semantic HTML from validated data. Raw clipboard markup is never stored.
export function proseMarkup(lines,fonts){
  let list='',html='';
  for(const line of lines){
    const next=['ol','ul'].includes(line.type)?line.type:'';
    if(next!==list){
      if(list)html+='</'+list+'>';
      list=next;
      if(list)html+='<'+list+'>';
    }
    const tag=list?line.kind??'p':line.type, style=lineStyle(line);
    if(list)html+='<li>';
    html+='<'+tag+(style?' style="'+escape(style)+'"':'')+'>';
    for(const run of line.runs){
      let part=escape(run.text).replaceAll('\n','<br>');
      for(const mark of new Set(run.marks))if(['strong','em','u','s'].includes(mark))part='<'+mark+'>'+part+'</'+mark+'>';
      const rules=[];
      for(const [name,format] of Object.entries(inlineStyles))if(run[name]!=null)rules.push(format(run[name]));
      if(isFont(run.fontFamily))fonts?.add(run.fontFamily);
      if(rules.length)part='<span style="'+escape(rules.join(';'))+'">'+part+'</span>';
      const href=safeLink(run.href);
      html+=href?'<a href="'+escape(href)+'">'+part+'</a>':part;
    }
    html+='</'+tag+'>';
    if(list)html+='</li>';
  }
  return html+(list?'</'+list+'>':'');
}
