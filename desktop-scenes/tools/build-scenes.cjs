// Turns the Claude mod's scenes (../dark-scenes/hooks/*.ts) into WebGL source for the desktop app.
// node tools/build-scenes.cjs <typescript package folder> <claude-code types file> [hooks folder]
const [,,tsPath,api,hooks=require('path').join(__dirname,'../../dark-scenes/hooks')]=process.argv
const ts=require(tsPath),fs=require('fs'),path=require('path'),os=require('os')
const K=ts.SyntaxKind
function build(name){
 const file=path.join(hooks,name+'.ts')
 const prog=ts.createProgram([file,api],{target:99,module:99,moduleResolution:100,strict:true,noEmit:true,types:[],skipLibCheck:true})
 const ck=prog.getTypeChecker(), sf=prog.getSourceFile(file)
 const ty=n=>{const t=ck.typeToString(ck.getTypeAtLocation(n)); return /^vec[234]$/.test(t)?t:t==='boolean'||t==='true'||t==='false'?'bool':t==='Pointer'?'Pointer':'float'}
 const names={long:'long_',frame:'frame_',fall:'fall_',noise:'noise_',step:'step',box:'box_',smoothstep:'ss',atan:'atan',first:'u_first',time:'u_time',dt:'u_dt',size:'u_size',composer:'u_comp',half:'half_',flat:'flat_',far:'far_',near:'near_',sample:'smp',join:'join_',line:'line_',length:'length',out:'o_',hash:'hash_',round:'round_',mod:'mod',open:'open_',body:'body_',sign:'sign_'}
 const ex=n=>{switch(n.kind){
  case K.NumericLiteral:return /[.e]/.test(n.text)?n.text:n.text+'.0'
  case K.Identifier:return names[n.text]&&!(['smoothstep','length','step','atan','mod'].includes(n.text)&&false)?names[n.text]:n.text
  case K.ParenthesizedExpression:return '('+ex(n.expression)+')'
  case K.PrefixUnaryExpression:return ts.tokenToString(n.operator)+ex(n.operand)
  case K.PostfixUnaryExpression:return ex(n.operand)+ts.tokenToString(n.operator)
  case K.ConditionalExpression:return `(${ex(n.condition)}?${ex(n.whenTrue)}:${ex(n.whenFalse)})`
  case K.BinaryExpression:{const o=n.operatorToken.getText();if(o==='%')return `mod(${ex(n.left)},${ex(n.right)})`;return ex(n.left)+(o==='==='?'==':o)+ex(n.right)}
  case K.PropertyAccessExpression:{const l=n.expression.getText(),r=n.name.text;return l==='v'?'v_'+r:ex(n.expression)+'.'+r}
  case K.CallExpression:{const c=n.expression,a=n.arguments.map(ex).join(',')
   if(ts.isPropertyAccessExpression(c)){const b=c.expression.getText();return c.name.text==='at'?`texelFetch(t_${b},ivec2(${a}),0)`:`texture(t_${b},${a})`}
   return ex(c)+'('+a+')'}
 }throw Error(K[n.kind]+' '+n.getText())}
 const st=n=>{switch(n.kind){
  case K.Block:return '{'+n.statements.map(st).join('\n')+'}'
  case K.VariableStatement:return n.declarationList.declarations.map(d=>`${ty(d.name)} ${ex(d.name)}=${ex(d.initializer)};`).join('')
  case K.ExpressionStatement:return ex(n.expression)+';'
  case K.ReturnStatement:return 'return '+ex(n.expression)+';'
  case K.IfStatement:return `if(${ex(n.expression)})${st(n.thenStatement)}`+(n.elseStatement?'else '+st(n.elseStatement):'')
  case K.ForStatement:{const d=n.initializer.declarations[0];return `for(float ${ex(d.name)}=${ex(d.initializer)};${ex(n.condition)};${ex(n.incrementor)})${st(n.statement)}`}
  case K.ForOfStatement:{const q=n.initializer.declarations[0].name.text;return `for(int i_=0;i_<u_n;i_++){Pointer ${q}=u_p[i_];${st(n.statement)}}`}
 }throw Error(K[n.kind])}
 const fns=[],pass={}
 for(const s of sf.statements){
  if(ts.isFunctionDeclaration(s))fns.push(`${s.type.getText()==='number'?'float':s.type.getText()} ${ex(s.name)}(${s.parameters.map(p=>(p.type.getText()==='number'?'float':p.type.getText())+' '+ex(p.name)).join(',')})${st(s.body)}`)
  if(ts.isVariableStatement(s)){const d=s.declarationList.declarations[0],f=d.initializer.arguments.find(a=>ts.isArrowFunction(a));if(f)pass[['clock','wake','grain'].includes(d.name.text)?d.name.text:'picture']=ts.isBlock(f.body)?st(f.body):'{return '+ex(f.body)+';}'}
 }
 return {fns:fns.join('\n'),pass}
}
// A desktop has no prompt box and no side panels: two wide seats, clear of the icons on the left.
const SEAT='vec4 seat(){return vec4(0.46,0.62,0.25,0.975)*u_size.x;}'
const HANDS=[['t1=PI/2.0-tick*2.0*PI/60.0','t1=PI/2.0-u_hands.x*2.0*PI'],['t2=PI/2.0-2.1-tick*2.0*PI/720.0','t2=PI/2.0-u_hands.y*2.0*PI']]
;(async()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'scenes-'))
 fs.writeFileSync(path.join(tmp,'look.mjs'),ts.transpileModule(fs.readFileSync(path.join(hooks,'look.ts'),'utf8'),{compilerOptions:{target:99,module:99}}).outputText.replace('./make-colors.js','./make-colors.mjs'))
 fs.copyFileSync(path.join(hooks,'make-colors.js'),path.join(tmp,'make-colors.mjs'))
 const look=await import(require('url').pathToFileURL(path.join(tmp,'look.mjs')))
 const shaders={}
 for(const {id} of look.SCENES){const s=build(id);const was=s.fns
  s.fns=s.fns.replace(/vec4 seat\(\)\{[^}]*\}/,SEAT);if(s.fns===was)throw Error('no seat in '+id);shaders[id]=s
  // The clock on the desktop tells the real time.
  if(id==='clockwork')for(const [from,to] of HANDS){if(!s.pass.picture.includes(from))throw Error('no hand');s.pass.picture=s.pass.picture.replace(from,to)}}
 fs.rmSync(tmp,{recursive:true})
 const out=path.join(__dirname,'../web/scenes.js')
 fs.writeFileSync(out,'// Generated by tools/build-scenes.cjs. Do not edit.\nwindow.SCENES='+JSON.stringify({list:look.SCENES,presets:look.PRESETS,defaults:look.DEFAULTS,shaders})+'\n')
 console.log('wrote',out,Object.keys(shaders).join(' '))
})()
