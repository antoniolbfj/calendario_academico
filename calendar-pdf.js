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

function calendarPdfMonthGrid_(month,x,y,width,gridRowHeight,theme,summaryLines) {
  const pieces=[];
  const summaryBelow=theme.monthlyTotalPosition==='AFTER_TABLE';
  const summaryHeight=summaryLines.length*CALENDAR_PDF_DETAIL_STEP_MM;
  const headY=y+5+(summaryBelow?0:summaryHeight);
  const summaryY=summaryBelow?headY+7*gridRowHeight:y+5;
  const summary='<div data-pdf-summary="'+month.key+'">'+
    calendarPdfDetailBoxes_(summaryLines,x,summaryY,width,theme.pdfInk)+'</div>';
  const title=calendarPdfText_(month.title,x,y,width,{bold:true,font:11,height:5});
  const dayWidth=width/7;
  const weekdays=dayWidth>=7?['Dom','Seg','Ter','Qua','Qui','Sex','Sáb']:['Do','Se','Te','Qa','Qi','Sx','Sá'];
  const weekend=normalizeHexColor_(theme.weekendColor,'#edf0ee');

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
    const schoolDay=isDay&&month.schoolDays.has(date);
    const nonSchoolDay=isDay&&!schoolDay&&month.nonSchoolDays&&month.nonSchoolDays[date];
    const background=normalizeHexColor_(nonSchoolDay&&nonSchoolDay.color,weekendColumn?weekend:theme.pdfSurface);
    const ink=contrastRatio_(theme.pdfInk,background)>=4.5?theme.pdfInk:bestTextColorForBg_(background);
    const items=(isDay&&month.display!=='NONE'&&month.dayItems[date])||[];
    const hasMarkers=items.length>0;
    pieces.push(calendarPdfText_(isDay?day:'',cellX,cellY,dayWidth,
      {center:!hasMarkers,bold:schoolDay,height:gridRowHeight,border:true,
        background:background,color:ink}));
    if(hasMarkers){
      const visible=items.slice(0,dayWidth>=12?3:1);
      visible.forEach(function(item,i){
        pieces.push(calendarPdfBox_('',cellX+dayWidth-1.7-i*1.55,cellY+(gridRowHeight-1.15)/2,1.15,1.15,
          'border-radius:50%;background:'+normalizeHexColor_(item.color,theme.pdfInk)+';border:.12mm solid var(--ink);'));
      });
      if(dayWidth>=34&&month.display==='NAMES'){
        const label=calendarPdfWrap_(items[0].title,dayWidth-11)[0];
        pieces.push(calendarPdfText_(label,cellX+6,cellY,dayWidth-11,{height:gridRowHeight,color:ink}));
      }
    }
  }
  const grid='<div data-pdf-grid="'+month.key+'">'+pieces.join('')+'</div>';
  return '<section class="pdf-month" data-month="'+month.key+'">'+title+
    (summaryBelow?grid+summary:summary+grid)+'</section>';
}

function calendarPdfAppendLines_(lines,value,width,options) {
  const opts=options||{};
  const inset=opts.date?26:0;
  calendarPdfWrap_(value,width-inset).forEach(function(line,index){
    lines.push({text:line,bold:!!opts.bold,inset:inset,date:index===0?opts.date:'',color:index===0?opts.color:''});
  });
}

function calendarPdfSummaryLines_(month,summary,width) {
  const lines=[];
  calendarPdfAppendLines_(lines,'Dias letivos: '+month.total,width,{bold:true});
  if(!summary.rows.length)return lines;
  const days=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom','Total'];
  summary.rows.forEach(function(row){
    const counts=row.values.map(function(value,i){return days[i]+' '+value;});
    // O total do mês abre a seção. As demais linhas mantêm seus rótulos e totais.
    const monthly=row.kind==='month';
    const values=(monthly?counts.slice(0,7):counts).join(' · ');
    calendarPdfAppendLines_(lines,(monthly?'':row.label+' · ')+values,width,{bold:!monthly});
  });
  calendarPdfAppendLines_(lines,summary.accumulated+' · '+summary.milestone,width);
  if(summary.periods.length)calendarPdfAppendLines_(lines,'Dias letivos por período: '+summary.periods.join(' · '),width);
  return lines;
}

function calendarPdfEventSection_(month,width) {
  const lines=[];
  if(!month.events.length)calendarPdfAppendLines_(lines,'Nenhum evento neste mês.',width);
  month.events.forEach(function(event){
    calendarPdfAppendLines_(lines,event.title,width,{date:event.dateLabel||'—',color:event.color});
  });
  return {heading:month.title+' — Eventos',lines:lines};
}

// Cada coluna começa com o mês correspondente, inclusive quando um título
// longo continua de uma coluna ou folha anterior.
function calendarPdfTakeColumn_(sequence,capacity) {
  const column=[];
  while(sequence.index<sequence.sections.length&&column.length+2<=capacity){
    const section=sequence.sections[sequence.index];
    column.push({text:section.heading+(sequence.offset?' — continuação':''),bold:true});
    let end=Math.min(sequence.offset+capacity-column.length,section.lines.length);
    if(end<section.lines.length){
      let boundary=end;
      while(boundary>sequence.offset&&section.lines[boundary].inset&&!section.lines[boundary].date)boundary--;
      if(boundary>sequence.offset)end=boundary;
    }
    column.push(...section.lines.slice(sequence.offset,end));
    sequence.offset=end;
    if(sequence.offset<section.lines.length)break;
    sequence.index++;
    sequence.offset=0;
  }
  return column;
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
  const pages=[];
  let continuations=0;

  const headerWidth=width-(theme.logoUrl?36:0);
  const titleLines=calendarPdfWrap_(calendar.title,headerWidth,14);
  const institutionLines=theme.headerText?calendarPdfWrap_(theme.headerText,headerWidth,9):[];
  function page_(body,kind){
    pages.push({body:body,kind:kind});
  }
  function detailPages_(sequence,columnCount,columnWidth){
    const capacity=Math.floor((bottom-top)/CALENDAR_PDF_DETAIL_STEP_MM);
    while(sequence.index<sequence.sections.length){
      throwIfOperationCancelled_(progressToken);
      const columns=[];
      for(let i=0;i<columnCount;i++){
        const lines=calendarPdfTakeColumn_(sequence,capacity);
        columns.push(calendarPdfDetailBoxes_(lines,i*(columnWidth+gap),top,columnWidth,ink));
      }
      page_(columns.join(''),'continuation');
      continuations++;
    }
  }

  for(let index=0;index<months.length;index+=size){
    throwIfOperationCancelled_(progressToken);
    const group=months.slice(index,index+size);
    const side=theme.monthEventsLayout==='SIDE_BY_SIDE';
    const gridWidth=side?width*.58:width;
    const tileWidth=(gridWidth-gap*(cols-1))/cols;
    const summaries=group.map(function(month){
      const summary={rows:[]};
      schoolDayFootnoteHtml_(school,[month.key],eventTypes,summary);
      return calendarPdfSummaryLines_(month,summary,tileWidth);
    });
    const maxTileHeight=(bottom-top-gap*(rows-1))/rows;
    const largestSummary=Math.max(...summaries.map(function(lines){return lines.length;}));
    const gridRowHeight=Math.max(4.1,Math.min(size<=2?6:5.2,
      Math.floor((maxTileHeight-5-largestSummary*CALENDAR_PDF_DETAIL_STEP_MM)*10/7)/10));
    const gridHeight=5+7*gridRowHeight;
    const maxSummary=Math.floor((maxTileHeight-gridHeight)/CALENDAR_PDF_DETAIL_STEP_MM);
    const overflow=[];
    let gridBottom=top;
    let bandHeight=0;
    const grids=group.map(function(month,i){
      const lines=summaries[i].slice(0,maxSummary);
      if(lines.length<summaries[i].length){
        overflow.push({heading:month.title+' — Dias letivos (continuação)',lines:summaries[i].slice(lines.length)});
      }
      const html=calendarPdfMonthGrid_(month,(i%cols)*(tileWidth+gap),gridBottom,tileWidth,gridRowHeight,gridTheme,lines);
      bandHeight=Math.max(bandHeight,gridHeight+lines.length*CALENDAR_PDF_DETAIL_STEP_MM);
      if(i%cols===cols-1||i===group.length-1){
        gridBottom+=bandHeight+gap;
        bandHeight=0;
      }
      return html;
    }).join('');

    const columnCount=side?1:2;
    const detailWidth=side?width-gridWidth-gap:(width-gap)/2;
    const detailY=side?top:gridBottom;
    const detailX=side?gridWidth+gap:0;
    const capacity=Math.max(0,Math.floor((bottom-detailY)/CALENDAR_PDF_DETAIL_STEP_MM));
    const sections=group.map(function(month){return calendarPdfEventSection_(month,detailWidth);});
    const sequence={sections:sections,index:0,offset:0};
    const combinedLength=sections.reduce(function(total,section){return total+section.lines.length+1;},0);
    const columnHeight=side?capacity:Math.min(capacity,Math.max(2,Math.ceil((combinedLength+1)/2)));
    const events=[];
    for(let i=0;i<columnCount;i++){
      const lines=calendarPdfTakeColumn_(sequence,columnHeight);
      if(lines.length)events.push('<section data-pdf-event-column="'+(i+1)+'">'+
        calendarPdfDetailBoxes_(lines,detailX+i*(detailWidth+gap),detailY,detailWidth,ink)+'</section>');
    }
    page_(grids+events.join(''),'calendar');
    detailPages_({sections:overflow,index:0,offset:0},1,width);
    detailPages_(sequence,2,(width-gap)/2);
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
    detailPages_({sections:[{heading:'Informações do documento',lines:noteLines}],index:0,offset:0},1,width);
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
