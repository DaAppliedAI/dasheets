import {openEditor} from '../start';
import {localHost} from '../host';
import {SheetEditor} from '@da-editor/sheets';
import {ENGINE, parseWorkbook, sheetEngine} from '@da-editor/sheet-engine';
import '@da-editor/sheets/styles.css';

openEditor(async () => {
  const doc = parseWorkbook({format:ENGINE, version:1, id:'garden-sheet', title:'Plant inventory',
    revision:0, revs:{}, sheets:[{id:'s1', name:'Plants',rows:60,cols:16,cells:{
      A1:{v:'Plant'},B1:{v:'Count'},A2:{v:'Daisy'},B2:{v:'3'},A3:{v:'Rose'},B3:{v:'4'},
      C1:{v:'Bed'},D1:{v:'Cost each'},E1:{v:'Cost'},C2:{v:'East gate'},D2:{v:'5'},E2:{v:'=B2*D2'},C3:{v:'Terrace'},D3:{v:'8'},E3:{v:'=B3*D3'},E4:{v:'=SUM(E2:E3)'},A4:{v:'Total'},B4:{v:'=SUM(B2:B3)'}
    }}]});
  const host = localHost(sheetEngine, doc, localStorage);
  return <SheetEditor host={host} workbook={await host.load()} />;
});
