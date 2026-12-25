import {parseWorkbook, sheetTransaction} from '@da-editor/sheet-engine';
export const workbook=()=>parseWorkbook({format:'dafellow.sheet',version:1,id:'synthetic-garden-sheet',title:'Garden observations',revision:0,revs:{},sheets:[{id:'s1',name:'Plants',rows:20,cols:6,cells:{A1:{v:'Plant'},B1:{v:'Count'},A2:{v:'Daisy'},B2:{v:'3'},A3:{v:'Rose'},B3:{v:'4'},C3:{v:'5'},B4:{v:'=SUM(B2:B3)'}}}]});
export const sheetEdit=(d:ReturnType<typeof workbook>)=>sheetTransaction(d,[{op:'set',sheet:'s1',cells:{B2:'6'}}],{expect:{'s1!B2':d.revs['s1!B2']??0}});
