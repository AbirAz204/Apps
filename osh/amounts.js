const ungroup = value => String(value ?? '').replaceAll(',', '');
const validGrouping = value => !value.includes(',') || /^-?\d{1,3}(?:,\d{3})+(?:\.\d*)?$/.test(value);
const priorValues = new WeakMap();

export function formatAmountInput(value, regroup = false) {
 if (typeof value === 'number' && Number.isFinite(value)) value = value.toFixed(Number.isInteger(value) ? 0 : 2);
 if (!regroup && !validGrouping(String(value ?? ''))) return value;
 const raw = ungroup(value);
 if (!/^-?\d*(?:\.\d*)?$/.test(raw)) return value;
 const [whole, fraction] = raw.split('.');
 const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
 return fraction === undefined ? grouped : grouped + '.' + fraction;
}

export function parseAmountInput(value, min = 1) {
 if (!validGrouping(String(value ?? ''))) throw Error('יש להשתמש בפסיקים לאלפים ובנקודה לאגורות');
 const match = /^(-?)(\d*)(?:\.(\d{0,2}))?$/.exec(ungroup(value));
 if (!match || !(match[2] || match[3])) throw Error('יש להזין סכום עם עד שתי ספרות אחרי הנקודה');
 const [, sign, whole, fraction = ''] = match;
 const minor = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * (sign ? -1 : 1);
 if (!Number.isSafeInteger(minor) || minor < min || minor > 1e11) throw Error('יש להזין סכום תקין');
 return minor || 0;
}

export function groupAmountField(input, incremental = false) {
 const { value, selectionStart, selectionEnd, selectionDirection } = input;
 const regroup = incremental && validGrouping(priorValues.get(input) ?? input.defaultValue);
 const formatted = formatAmountInput(value, regroup);
 priorValues.set(input, formatted);
 if (formatted === value) return;
 const position = index => {
  const logicalOffset = ungroup(value.slice(0, index)).length;
  let count = 0, cursor = 0;
  while (cursor < formatted.length && count < logicalOffset) {
   if (formatted[cursor] !== ',') count++;
   cursor++;
  }
  return cursor;
 };
 input.value = formatted;
 input.setSelectionRange(position(selectionStart), position(selectionEnd), selectionDirection);
}

export function deleteAcrossAmountSeparator(event, input) {
 if (!event.cancelable || input.selectionStart !== input.selectionEnd || !validGrouping(input.value)) return;
 const cursor = input.selectionStart, value = input.value;
 const backward = event.inputType === 'deleteContentBackward' && value[cursor - 1] === ',';
 const forward = event.inputType === 'deleteContentForward' && value[cursor] === ',';
 if (!backward && !forward) return;
 event.preventDefault();
 const start = backward ? cursor - 2 : cursor;
 const end = backward ? cursor : cursor + 2;
 input.setRangeText('', start, end, 'start');
 groupAmountField(input, true);
 input.dispatchEvent(new Event('input', { bubbles:true }));
}

// A local, deliberately narrow grammar: never guess between several amounts.
export function quickFields(text,defaultDate,today){
 let value=text.trim(),date=defaultDate;
 const when=value.match(/(?:^|\s)(היום|אתמול|שלשום|\d{1,2}[/.]\d{1,2}(?:[/.]\d{4})?)$/);
 if(when&&(!when[1].includes('.')||when[1].split('.').length===3)){
  const word=when[1],parts=word.split(/[/.]/).map(Number);
  if(parts.length>1){
   date=[parts[2]||defaultDate.slice(0,4),String(parts[1]).padStart(2,'0'),String(parts[0]).padStart(2,'0')].join('-');
   const parsed=new Date(date+'T12:00:00Z');
   if(!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date)throw Error('התאריך אינו תקין');
  }else{
   const parsed=new Date(today+'T12:00:00Z');
   parsed.setUTCDate(parsed.getUTCDate()-['היום','אתמול','שלשום'].indexOf(word));
   date=parsed.toISOString().slice(0,10);
  }
  value=value.slice(0,when.index).trim();
 }
 const tokens=value.replace(/₪|ש״ח|ש"ח/g,' ').trim().split(/\s+/);
 const numbers=tokens.filter(t=>/^[\d.,]+$/.test(t));
 if(numbers.length!==1||tokens.length<2||tokens.some(t=>/[$€£]|^(?:USD|EUR|GBP|דולר|אירו|יורו)$|^[−+-]\d/i.test(t)))throw Error('יש להזין מקום וסכום אחד בשקלים');
 const amount=parseAmountInput(numbers[0]),place=tokens.filter(t=>t!==numbers[0]).join(' ');
 if(!place||place.length>120)throw Error('יש לבדוק את שם המקום');
 return {place,date,amount};
}
