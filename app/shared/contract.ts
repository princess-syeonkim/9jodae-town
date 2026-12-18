export type Lesson=1|2|3|4|5|6
export type Vehicle='bus'|'ambulance'|'truck'
export type Resident='parent'|'merchant'|'elder'|'river'
export type Point={id:string,x:number,y:number}
export type Edge={a:string,b:string}
export type Design={nodes:Point[],edges:Edge[],ties:string[],color?:string}
export type Run={id:string,model:string,vehicle:Vehicle,design:Design,material:number,peak:number|null,location:number|null,outcome:'compare'|'pass'|'limit'|'unstable'|'invalid',profile:number[],conditions:string}
export type Decision={lesson:Lesson,student:string,question:string,evidence:string,choice:'accept'|'hold'|'reject',reason:string,change:string,source:'live'|'card'}
export type Interview={resident:Resident,ask:string,answer:string,source:'live'|'card'}
export type Record6={
 marks:{place:string,x:number,y:number,note:string}[],problem:string,interviews:Interview[],needs:string,
 priority:string,criteria:string[],vehicle:Vehicle|null,ideas:Design[],strategy:string,prediction:string,
 lab?:Design,labRun?:Run,interpretation:string,plan:string,draft?:Design,bridgeName?:string,drivePrediction?:string,driveInterpretation?:string,history?:Run[],first?:Run,last?:Run,
 decisions:Decision[],justification:string,sdg:string,proposal:string,limits:string,action:string,
 reflection:string[],notes:Partial<Record<Lesson,string>>,completed:Lesson[]
}
export type AidProps={kind:'resident'|'coach'|'teacher'|'tour',resident?:Resident,lesson:Lesson,group:number,
 record:Record6,student:string,onDecision:(d:Decision)=>void,onInterview:(v:Interview)=>void}
export type ToolProps={lesson:Lesson,role:'teacher'|'student',mode:'class'|'free'|'guided'|'preview',
 group:number,record:Record6,groups:Partial<Record<number,Record6>>,patch:(p:Partial<Record6>)=>void,
 finish:()=>void,home:()=>void,aid:(p:Pick<AidProps,'kind'|'resident'|'student'>)=>import('react').ReactNode,
 run:(d:Design,v:Vehicle)=>Run,links:(r:Record6)=>string[],phase:string,setPhase:(s:string)=>void}
