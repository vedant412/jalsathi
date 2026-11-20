import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Pressable,ScrollView,StyleSheet,Switch,Text,TextInput,View} from 'react-native';
import type {Api} from '../../packages/api-types/index';
import {Evidence} from './Evidence';
import {useTranslation,type Language} from './i18n';
import {color,radius,space,type} from './theme';
import {Icon,Logo,Muted,Notice} from './ui';

type Answer={text:string;mode:string;evidence:unknown};
type Turn={question:string;answer?:Answer;error?:string};
const suggestions=[
 {label:'Water outlook',question:'Will water be short in the next 7 days?',icon:'water-outline'},
 {label:'Weather',question:'What is the current weather near my village?',icon:'partly-sunny-outline'},
 {label:'Mandi Prices',question:'What are the latest mandi prices?',icon:'trending-up-outline'},
] as const;

export function AssistantChat({active,api,villageId,villageLabel,language,days,onChooseVillage}:{
 active:boolean;api:Api;villageId:string;villageLabel:string;language:Language;days:7|15;onChooseVillage:()=>void;
}){
 const {t}=useTranslation();
 const [turns,setTurns]=useState<Turn[]>([]);
 const [draft,setDraft]=useState('');
 const [consent,setConsent]=useState(false);
 const [showOptions,setShowOptions]=useState(false);
 const [sending,setSending]=useState(false);
 const scroll=useRef<React.ComponentRef<typeof ScrollView>>(null);
 const input=useRef<React.ComponentRef<typeof TextInput>>(null);
 const follow=useRef(false);
 const canSend=!!villageId&&!sending&&draft.trim().length>=2;
 const canReset=!sending&&(turns.length>0||draft.length>0);

 useEffect(()=>{
  if(!active||!turns.length)return;
  const frame=requestAnimationFrame(()=>scroll.current?.scrollToEnd({animated:false}));
  return ()=>cancelAnimationFrame(frame);
 },[active,turns.length]);

 async function send(question:string,retryIndex?:number){
  if(!villageId||sending||question.length<2)return;
  const index=retryIndex??turns.length;
  follow.current=true;
  setSending(true);
  if(retryIndex===undefined)setDraft('');
  setTurns(previous=>retryIndex===undefined?[...previous,{question}]:previous.map((turn,i)=>i===index?{question}:turn));
  try{
   const answer=await api.request<Answer>('/assistant/messages','POST',{village_id:villageId,question,language,days,consent});
   setTurns(previous=>previous.map((turn,i)=>i===index?{question,answer}:turn));
  }catch(error){
   setTurns(previous=>previous.map((turn,i)=>i===index?{question,error:(error as Error).message||'Could not send your message.'}:turn));
  }finally{
   follow.current=true;
   setSending(false);
  }
 }

 return <View style={s.chat}>
  <View style={s.header}>
   <View style={s.context}>
    <Text accessibilityRole="header" style={type.heading}>{t('JalSathi assistant')}</Text>
    <Pressable accessibilityRole="button" onPress={onChooseVillage} style={s.village}>
     <Icon name="location-outline" size={15}/><Muted style={s.villageLabel}>{villageLabel}</Muted>
    </Pressable>
   </View>
   <Pressable accessibilityRole="button" accessibilityLabel={t('Chat settings')} accessibilityState={{expanded:showOptions}} onPress={()=>setShowOptions(!showOptions)} style={s.iconButton}>
    <Icon name="options-outline" size={21}/>
   </Pressable>
   <Pressable accessibilityRole="button" accessibilityLabel={t('New chat')} accessibilityState={{disabled:!canReset}} disabled={!canReset} onPress={()=>{setTurns([]);setDraft('')}} style={[s.iconButton,!canReset&&s.disabled]}>
    <Icon name="create-outline" size={21}/>
   </Pressable>
  </View>
  {showOptions&&<View style={s.options}>
   <Text style={[type.small,s.context]}>{t('Allow question & evidence sharing with Gemini')}</Text>
   <Switch accessibilityLabel={t('Allow question & evidence sharing with Gemini')} value={consent} onValueChange={setConsent} trackColor={{true:color.green,false:color.border}}/>
  </View>}
  <ScrollView ref={scroll} style={s.transcript} contentContainerStyle={s.messages} keyboardShouldPersistTaps="handled" onContentSizeChange={()=>{
   if(follow.current&&active){follow.current=false;scroll.current?.scrollToEnd({animated:true})}
  }}>
   {!turns.length&&<View style={s.welcome}>
    <View style={s.welcomeMark}><Logo size={42}/></View>
    <Text accessibilityRole="header" style={[type.display,s.center]}>{t('How can I help?')}</Text>
    <Muted style={s.center}>{t('Ask about current weather, water outlooks, market prices or schemes.')}</Muted>
    {villageId?<View style={s.suggestions}>{suggestions.map(prompt=><Pressable key={prompt.label} accessibilityRole="button" style={s.suggestion} onPress={()=>{setDraft(t(prompt.question));input.current?.focus()}}>
     <Icon name={prompt.icon} size={16}/><Text style={type.label}>{t(prompt.label)}</Text>
    </Pressable>)}</View>:<Pressable accessibilityRole="button" onPress={onChooseVillage} style={s.suggestion}>
     <Icon name="location-outline" size={16}/><Text style={type.label}>{t('Choose your village')}</Text>
    </Pressable>}
   </View>}
   {turns.map((turn,index)=><View key={index} style={s.turn}>
    <View style={s.bubble}><Text selectable style={s.message}>{turn.question}</Text></View>
    <View style={s.reply}>
     <View style={s.replyMark}><Logo size={24}/></View>
     <View style={s.context}>
      {turn.answer?<AssistantReply answer={turn.answer}/>:turn.error?
       <><Notice tone="error">{t(turn.error)}</Notice><Pressable accessibilityRole="button" accessibilityState={{disabled:sending}} disabled={sending} onPress={()=>void send(turn.question,index)} style={[s.textButton,sending&&s.disabled]}><Text style={s.action}>{t('Try again')}</Text></Pressable></>:
       <View style={s.thinking}><ActivityIndicator color={color.green}/><Text accessibilityLiveRegion="polite" style={type.small}>{t('Thinking…')}</Text></View>}
     </View>
    </View>
   </View>)}
  </ScrollView>
  <View style={s.composer}>
   <TextInput ref={input} accessibilityLabel={t('Your question')} placeholder={t('Message JalSathi')} placeholderTextColor={color.textMuted}
    style={s.input} multiline maxLength={2000} value={draft} onChangeText={setDraft}/>
   <Pressable accessibilityRole="button" accessibilityLabel={t('Send message')} accessibilityState={{disabled:!canSend}} disabled={!canSend}
    onPress={()=>void send(draft.trim())} style={[s.send,!canSend&&s.disabled]}>
    <Icon name="arrow-up" size={23} tint={color.bg}/>
   </Pressable>
  </View>
 </View>;
}

function AssistantReply({answer}:{answer:Answer}){
 const {t}=useTranslation();
 const [showEvidence,setShowEvidence]=useState(false);
 return <>
  <Text selectable accessibilityLiveRegion="polite" style={s.message}>{answer.text}</Text>
  <Muted style={s.answerMode}>{answer.mode==='gemini_explanation'?t('AI answer'):t('Answer from available evidence')}</Muted>
  {!!answer.evidence&&<Pressable accessibilityRole="button" accessibilityState={{expanded:showEvidence}} style={s.textButton} onPress={()=>setShowEvidence(!showEvidence)}>
   <Icon name="document-text-outline" size={16}/><Text style={s.action}>{t('Sources and evidence')}</Text>
   <Icon name={showEvidence?'chevron-up':'chevron-down'} size={14}/>
  </Pressable>}
  {showEvidence&&<Evidence value={answer.evidence}/>}
 </>;
}

const s=StyleSheet.create({
 chat:{flex:1,width:'100%',maxWidth:680,alignSelf:'center',paddingHorizontal:space.lg},
 header:{flexDirection:'row',alignItems:'center',gap:space.xs,paddingVertical:space.sm,borderBottomWidth:1,borderBottomColor:color.border},
 context:{flex:1,minWidth:0},
 village:{flexDirection:'row',alignItems:'center',gap:space.xs,alignSelf:'flex-start',maxWidth:'100%',paddingVertical:space.xs},
 villageLabel:{flexShrink:1},
 iconButton:{width:44,height:44,alignItems:'center',justifyContent:'center',borderRadius:radius.pill},
 disabled:{opacity:.45},
 options:{flexDirection:'row',alignItems:'center',gap:space.sm,padding:space.md,marginTop:space.sm,backgroundColor:color.bgAlt,borderRadius:radius.input},
 transcript:{flex:1,minHeight:0},
 messages:{flexGrow:1,paddingTop:space.md,paddingBottom:space.xl},
 welcome:{flex:1,justifyContent:'center',alignItems:'center',gap:space.md,paddingVertical:space.xl},
 welcomeMark:{width:68,height:68,borderRadius:34,backgroundColor:color.sage,alignItems:'center',justifyContent:'center'},
 center:{textAlign:'center',maxWidth:340},
 suggestions:{flexDirection:'row',justifyContent:'center',flexWrap:'wrap',gap:space.sm,marginTop:space.sm},
 suggestion:{flexDirection:'row',alignItems:'center',gap:space.sm,borderWidth:1,borderColor:color.border,borderRadius:radius.pill,minHeight:44,paddingHorizontal:space.md},
 turn:{gap:space.lg,marginBottom:space.xl},
 bubble:{alignSelf:'flex-end',maxWidth:'86%',borderRadius:20,backgroundColor:color.sage,paddingVertical:space.md,paddingHorizontal:space.lg},
 message:{...type.body,fontSize:15,lineHeight:24},
 reply:{flexDirection:'row',alignItems:'flex-start',gap:space.sm},
 replyMark:{width:34,height:34,borderRadius:17,borderWidth:1,borderColor:color.border,alignItems:'center',justifyContent:'center'},
 thinking:{flexDirection:'row',alignItems:'center',gap:space.sm,minHeight:34},
 answerMode:{marginTop:space.sm},
 textButton:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',gap:space.xs,minHeight:44},
 action:{...type.label,color:color.greenDark},
 composer:{flexDirection:'row',alignItems:'flex-end',gap:space.sm,borderWidth:1,borderColor:color.border,borderRadius:24,backgroundColor:color.bgAlt,padding:6,marginBottom:space.sm},
 input:{...type.body,flex:1,minWidth:0,minHeight:44,maxHeight:120,fontSize:16,paddingVertical:space.md,paddingHorizontal:space.sm},
 send:{width:44,height:44,borderRadius:22,backgroundColor:color.green,alignItems:'center',justifyContent:'center'},
});
