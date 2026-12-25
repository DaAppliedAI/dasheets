import {describe,it} from 'vitest';
import {engineConformance} from '@da-editor/contract/conformance';
import {sheetEngine,sheetTransaction} from '@da-editor/sheet-engine';
import {workbook,sheetEdit} from './synthetic-fixtures';
describe('sheet: ten contract cases',()=>{
 const cases=engineConformance(sheetEngine,{doc:workbook(),edit:sheetEdit,unrelatedEdit:d=>sheetTransaction(d,[{op:'set',sheet:'s1',cells:{F10:'note'}}]),anchor:d=>({documentId:d.id,revision:d.revision,target:{kind:'range',sheet:'s1',range:'B2:C4'}}),anchoredEdit:d=>sheetTransaction(d,[{op:'set',sheet:'s1',cells:{C3:'8'}}]),invalid:d=>sheetTransaction(d,[{op:'set',sheet:'missing',cells:{A1:'x'}}]),sameContent:(a,b)=>JSON.stringify(a.sheets)===JSON.stringify(b.sheets)&&a.title===b.title});
 for(const c of cases)it(c.name,c.run);
});
