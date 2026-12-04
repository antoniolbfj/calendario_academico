/**
 * Composição física do documento oficial. Cada folha contém caixas posicionadas
 * antes da conversão. A página HTML não precisa redistribuir grades ou eventos.
 */

const CALENDAR_PDF_TEXT_PT = 9;
const CALENDAR_PDF_LINE_MM = 4;
const CALENDAR_PDF_DETAIL_STEP_MM = 4.6;

function calendarPdfWrap_(value, width, font) {
  // Reserva espaço para diferenças entre fontes instaladas no conversor.
  return printWrapPlainTextLines_(String(value == null ? '' : value), width * .76, font || CALENDAR_PDF_TEXT_PT);
}

function calendarPdfMm_(value) {
  return Number(value.toFixed(3))+'mm';
}

function calendarPdfBox_(content,x,y,w,h,css,tag) {
  const element=tag||'div';
  return '<'+element+' class="pdf-box" style="left:'+calendarPdfMm_(x)+';top:'+calendarPdfMm_(y)+
    ';width:'+calendarPdfMm_(w)+';height:'+calendarPdfMm_(h)+';'+(css||'')+'">'+content+'</'+element+'>';
}

function calendarPdfText_(value,x,y,w,options) {
  const opts=options||{};
  const font=opts.font||CALENDAR_PDF_TEXT_PT;
  return calendarPdfBox_(escapeHtml_(value),x,y,w,opts.height||CALENDAR_PDF_LINE_MM,
    'font-size:'+font+'pt;line-height:'+calendarPdfMm_(opts.height||CALENDAR_PDF_LINE_MM)+
    ';font-weight:'+(opts.bold?'bold':'normal')+';text-align:'+(opts.center?'center':(opts.right?'right':'left'))+
    ';'+(opts.color?'color:'+opts.color+';':'')+(opts.background?'background:'+opts.background+';':'')+
    (opts.border?'border:0.13mm solid var(--line);':''));
}

function calendarPdfMonthGrid_(month,x,y,width,gridRowHeight,theme) {
  const pieces=[];
  const totalText='Dias letivos: '+month.total;
  const totalBelow=theme.monthlyTotalPosition==='AFTER_TABLE';
  pieces.push(calendarPdfText_(month.title,x,y,width,{bold:true,font:11,height:5}));
  if(!totalBelow)pieces.push(calendarPdfText_(totalText,x,y+5,width));
  const headY=y+(totalBelow?5:9);
  const dayWidth=width/7;
  const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const weekend=normalizeHexColor_(theme.weekendColor,'#edf0ee');
  const weekendInk=contrastRatio_(theme.pdfInk,weekend)>=4.5?theme.pdfInk:bestTextColorForBg_(weekend);

  weekdays.forEach(function(label,column){
    pieces.push(calendarPdfText_(label,x+column*dayWidth,headY,dayWidth,{center:true,bold:true,height:gridRowHeight,border:true}));
  });
  for(let index=0;index<42;index++){
    const day=index-month.startDay+1;
    const column=index%7;
    const cellX=x+column*dayWidth;
    const cellY=headY+(1+Math.floor(index/7))*gridRowHeight;
    const date=month.key+'-'+pad2_(day);
    const isDay=day>0&&day<=month.dayCount;
    const weekendColumn=column===0||column===6;
    const items=(isDay&&month.display!=='NONE'&&month.dayItems[date])||[];
    const hasMarkers=items.length>0;
    pieces.push(calendarPdfText_(isDay?day:'',cellX,cellY,dayWidth,
      {center:!hasMarkers,bold:isDay&&month.schoolDays.has(date),height:gridRowHeight,border:true,
        background:weekendColumn?weekend:theme.pdfSurface,color:weekendColumn?weekendInk:theme.pdfInk}));
    if(hasMarkers){
      const visible=items.slice(0,dayWidth>=12?3:1);
      visible.forEach(function(item,i){
        pieces.push(calendarPdfBox_('',cellX+dayWidth-1.7-i*1.55,cellY+(gridRowHeight-1.15)/2,1.15,1.15,
          'border-radius:50%;background:'+normalizeHexColor_(item.color,theme.pdfInk)+';border:.12mm solid var(--ink);'));
      });
      if(dayWidth>=34&&month.display==='NAMES'){
        const label=calendarPdfWrap_(items[0].title,dayWidth-11)[0];
        pieces.push(calendarPdfText_(label,cellX+6,cellY,dayWidth-11,{height:gridRowHeight,color:weekendColumn?weekendInk:theme.pdfInk}));
      }
    }
  }
  if(totalBelow)pieces.push(calendarPdfText_(totalText,x,headY+7*gridRowHeight,width));
  return '<section class="pdf-month" data-month="'+month.key+'">'+pieces.join('')+'</section>';
}

function calendarPdfDetailLines_(month, summary, width) {
  const lines=[];
  function add(value,options){
    const opts=options||{};
    const inset=opts.date?26:0;
    calendarPdfWrap_(value,width-inset).forEach(function(line,index){
      lines.push({text:line,bold:!!opts.bold,inset:inset,date:index===0?opts.date:'',color:index===0?opts.color:''});
    });
  }
  add(month.title+' — Eventos',{bold:true});
  if(!month.events.length)add('Nenhum evento neste mês.');
  month.events.forEach(function(event){add(event.title,{date:event.dateLabel||'—',color:event.color});});
  if(summary.rows.length){
    add('Dias letivos por dia da semana',{bold:true});
    const days=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom','Total'];
    summary.rows.forEach(function(row){
      add(row.label+'   '+row.values.map(function(value,i){return days[i]+' '+value;}).join(' · '),{bold:row.kind!=='month'});
    });
    add(summary.accumulated+' · '+summary.milestone);
    if(summary.periods.length)add('Dias letivos por período: '+summary.periods.join(' · '));
  }
  return lines;
}

function calendarPdfDetailBoxes_(lines,x,y,w,ink) {
  return lines.map(function(line,i){
    const top=y+i*CALENDAR_PDF_DETAIL_STEP_MM;
    const date=line.date?calendarPdfBox_('',x,top+1.5,1.35,1.35,
      'border-radius:50%;background:'+normalizeHexColor_(line.color,ink)+';border:.12mm solid var(--ink);')+
      calendarPdfText_(line.date,x+2.4,top,23.6,{bold:true}):'';
    return date+calendarPdfText_(line.text,x+(line.inset||0),top,w-(line.inset||0),{bold:line.bold});
  }).join('');
}

function composeCalendarPdf_(calendar,theme,immutable,months,school,eventTypes,progressToken) {
  const profile=previewPrintProfile_(theme,months.map(function(month){return 'data-event-count="'+month.events.length+'"';}));
  const width=profile.contentWidthMm-1;
  const height=profile.contentHeightMm-1.5;
  const size=THEME_MONTHS_PER_PAGE.indexOf(Number(theme.monthsPerPage))>=0?Number(theme.monthsPerPage):4;
  const cols=size===12&&profile.orientation==='portrait'?3:previewPageColumnCount_(size);
  const rows=Math.ceil(size/cols);
  const surface=normalizeHexColor_(theme.surfaceBg,'#ffffff');
  const text=normalizeHexColor_(theme.textColor,'#1b2420');
  const ink=contrastRatio_(text,surface)>=4.5?text:bestTextColorForBg_(surface);
  const accent=normalizeHexColor_(theme.accentColor,ink);
  const gridTheme=Object.assign({},theme,{pdfSurface:surface,pdfInk:ink});
  const top=20, bottom=height-8, gap=3;
  const rowHeight=Math.min(size<=2?6:5.2,Math.floor(((bottom-top-gap*(rows-1))/rows-9)*10/7)/10);
  if(rowHeight<4.1)throw new Error('Espaço insuficiente para a grade mensal do PDF.');
  const gridHeight=9+7*rowHeight;
  const pages=[];
  let continuations=0;

  const headerWidth=width-(theme.logoUrl?36:0);
  const titleLines=calendarPdfWrap_(calendar.title,headerWidth,14);
  const institutionLines=theme.headerText?calendarPdfWrap_(theme.headerText,headerWidth,9):[];
  function page_(body,kind){
    pages.push({body:body,kind:kind});
  }
  function detailPages_(sections){
    const capacity=Math.floor((bottom-top)/CALENDAR_PDF_DETAIL_STEP_MM);
    let pending=[];
    function flush_(){
      if(!pending.length)return;
      throwIfOperationCancelled_(progressToken);
      page_(calendarPdfDetailBoxes_(pending,0,top,width,ink),'continuation');
      continuations++;
      pending=[];
    }
    sections.forEach(function(section){
      let offset=0;
      while(offset<section.lines.length){
        if(pending.length+2>capacity)flush_();
        pending.push({text:section.heading+(offset?' — continuação':''),bold:true});
        const count=Math.min(capacity-pending.length,section.lines.length-offset);
        pending=pending.concat(section.lines.slice(offset,offset+count));
        offset+=count;
        if(offset<section.lines.length)flush_();
      }
    });
    flush_();
  }

  for(let index=0;index<months.length;index+=size){
    throwIfOperationCancelled_(progressToken);
    const group=months.slice(index,index+size);
    const side=size===1&&theme.monthEventsLayout==='SIDE_BY_SIDE';
    const gridWidth=side?width*.56:width;
    const tileWidth=(gridWidth-gap*(cols-1))/cols;
    const detailX=side?gridWidth+gap:0;
    const detailWidth=width-detailX;
    const detailY=side?top:top+Math.ceil(group.length/cols)*(gridHeight+gap);
    const summaries=group.map(function(month){
      const summary={rows:[]};
      schoolDayFootnoteHtml_(school,[month.key],eventTypes,summary);
      return summary;
    });
    const inline=group.map(function(month,i){return calendarPdfDetailLines_(month,summaries[i],detailWidth);});
    const lines=inline.reduce(function(all,items){return all.concat(items);},[]);
    const fits=detailY+lines.length*CALENDAR_PDF_DETAIL_STEP_MM<=bottom;
    const grids=group.map(function(month,i){
      return calendarPdfMonthGrid_(month,(i%cols)*(tileWidth+gap),top+Math.floor(i/cols)*(gridHeight+gap),tileWidth,rowHeight,gridTheme);
    }).join('');
    page_(grids+(fits?calendarPdfDetailBoxes_(lines,detailX,detailY,detailWidth,ink):''),'calendar');
    if(!fits)detailPages_(group.map(function(month,i){
      return {heading:month.title+' — Eventos e dias letivos',lines:calendarPdfDetailLines_(month,summaries[i],width).slice(1)};
    }));
  }

  const notes=[];
  if(titleLines.length>1)notes.push(calendar.title);
  if(institutionLines.length>1)notes.push(theme.headerText);
  const footerDetails=[];
  if(theme.footerText)footerDetails.push(theme.footerText);
  if(immutable){
    footerDetails.push(calendar.publicationNote||('Versão '+calendar.versionNumber));
    if(calendar.rectificationReasonPublic&&calendar.rectificationReason)footerDetails.push('Motivo da retificação: '+calendar.rectificationReason);
  }
  const footerLines=footerDetails.length?calendarPdfWrap_(footerDetails.join(' · '),width-46,9):[];
  if(footerLines.length>1)notes.push.apply(notes,footerDetails);
  if(notes.length){
    const noteLines=calendarPdfWrap_(notes.join('\n'),width).map(function(line){return {text:line};});
    detailPages_([{heading:'Informações do documento',lines:noteLines}]);
  }

  const stylesheet='@page{size:A4 '+profile.orientation+';margin:'+profile.marginMm+'mm}'+
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}'+
    'html,body{margin:0;padding:0;font-family:Arial,"Liberation Sans",sans-serif}'+
    '.pdf-sheet{position:relative;display:block;margin:0;page-break-inside:avoid;break-inside:avoid;'+
    'page-break-after:always;break-after:page;width:'+calendarPdfMm_(width)+';height:'+calendarPdfMm_(height)+
    ';background:'+surface+';color:'+ink+';--ink:'+ink+';--line:'+ink+'65}'+
    '.pdf-sheet:last-child{page-break-after:auto;break-after:auto}.pdf-box{position:absolute;margin:0;padding:0;white-space:pre}'+
    '.pdf-box img{display:block;max-width:100%;max-height:100%;object-fit:contain;object-position:left center}';
  const sheets=pages.map(function(page,i){
    const x=theme.logoUrl?36:0;
    const logo=theme.logoUrl?calendarPdfBox_('<img src="'+escapeHtml_(theme.logoUrl)+'" alt="Logo institucional">',0,1,33,12):'';
    const header=(institutionLines.length?calendarPdfText_(institutionLines[0],x,1,headerWidth):'')+
      calendarPdfText_(titleLines[0],x,institutionLines.length?6:2,headerWidth,{font:14,height:6,bold:true})+
      calendarPdfBox_('',0,15,width,.55,'background:'+accent+';');
    const footer=calendarPdfBox_('',0,height-6,width,.2,'background:var(--line);')+
      (footerLines.length===1?calendarPdfText_(footerLines[0],0,height-5,width-46):'')+
      calendarPdfText_((immutable?'Versão '+calendar.versionNumber+' · ':'')+'Página '+(i+1)+' de '+pages.length,0,height-5,width,{right:true});
    const legend=page.kind==='calendar'?calendarPdfText_('Datas em negrito indicam dias letivos.',0,15.8,width):'';
    return '<main class="pdf-sheet" data-page-kind="'+page.kind+'">'+logo+header+legend+page.body+footer+'</main>';
  }).join('');
  return {
    html:'<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>'+escapeHtml_(calendar.title)+
      '</title><style>'+stylesheet+'</style></head><body>'+sheets+'</body></html>',
    pageCount:pages.length,
    pageWidthMm:profile.pageWidthMm,
    pageHeightMm:profile.pageHeightMm,
    adaptation:{applied:continuations>0,additionalPages:continuations>0,additionalPageCount:continuations,
      message:continuations?'O PDF inclui '+continuations+' página(s) de detalhamento para preservar o conteúdo e a legibilidade.':''}
  };
}

// A saída só é liberada quando os dicionários de página confirmam o plano.
function calendarPdfMatchesPlan_(pdf, plan) {
  if(!pdf.startsWith('%PDF-')||!pdf.trimEnd().endsWith('%%EOF'))return false;
  const pageEntries=pdf.match(/\/Type\s*\/Page\b/g)||[];
  if(pageEntries.length!==plan.pageCount)return false;
  const mediaBoxes=Array.from(pdf.matchAll(/\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/g));
  const pointsPerMm=72/25.4;
  return mediaBoxes.length>0&&mediaBoxes.every(function(match){
    const width=Number(match[3])-Number(match[1]);
    const height=Number(match[4])-Number(match[2]);
    return Math.abs(width-plan.pageWidthMm*pointsPerMm)<2&&Math.abs(height-plan.pageHeightMm*pointsPerMm)<2;
  });
}
