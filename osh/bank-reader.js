// SheetJS CE 0.20.3 from cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js.
// Parse locally off the UI thread. Return cell values only, never sheet HTML or links.
importScripts('./sheetjs-0.20.3.min.js');
self.onmessage=async({data:file})=>{
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());
  const csv=/\.csv$/i.test(file.name);
  let input=bytes;
  if(csv){
   // Excel also exports Hebrew text as UTF-16 with a byte order mark.
   if(bytes[0]===255&&bytes[1]===254)input=new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
   else if(bytes[0]===254&&bytes[1]===255)input=new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
   else{
    try{input=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
    catch{input=new TextDecoder('windows-1255').decode(bytes)}
   }
  }
  const book=XLSX.read(input,{type:csv?'string':'array',raw:true,cellHTML:false,cellFormula:false,
   cellText:false,sheetRows:10002,sheets:0,codepage:1255});
  const sheet=book.Sheets[book.SheetNames[0]];
  const range=XLSX.utils.decode_range(sheet['!fullref']||sheet['!ref']);
  if(range.e.r>=10000||range.e.c>=100)throw Error();
  const rows=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,defval:'',blankrows:true});
  self.postMessage({rows,epoch1904:!!book.Workbook?.WBProps?.date1904});
 }catch{self.postMessage(null)}
};
