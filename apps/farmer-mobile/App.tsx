import React,{useEffect,useMemo,useRef,useState} from 'react';
import {View,Text,ScrollView,Pressable,Switch,Linking,Image,StyleSheet,KeyboardAvoidingView,Platform} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import {MarketTools,Notices,Attachments,uploadPhoto} from './Tools';
import {PrivacyTools} from './PrivacyTools';
import {Evidence} from './Evidence';
import {AuthForm} from './AuthForm';
import {AssistantChat} from './AssistantChat';
import {Api,Complaint,Village} from '../../packages/api-types/index';
import {categories} from '../../packages/shared-domain/index';
import {load,save,loadToken,saveToken} from './storage';
import {color,radius,space,type,font} from './theme';
import {Button,Field,Card,CardTitle,Muted,Badge,Chip,Segmented,ScreenHeader,ListRow,Notice,EmptyState,BottomNav,Icon,Logo,IconName} from './ui';
import {isLanguage,languageNames,LanguageContext,locales,translate,type Language} from './i18n';
import {LineChart,Sparkline,RadioCard,FarmScene} from './charts';

function Data({value,bare=false}:{value:any;bare?:boolean}){return <Evidence value={value} bare={bare}/>}
const cap=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1).replaceAll('_',' ');
const shortDay=(d:string,locale:string)=>{const t=new Date(d);return isNaN(+t)?String(d).slice(-5):t.toLocaleDateString(locale,{day:'numeric',month:'short'})};
const statusTone=(x:string):'good'|'warn'|'bad'|'neutral'=>['accepted','resolved'].includes(x)?'good':['rejected'].includes(x)?'bad':['submitted','pending_acknowledgement','needs_information','needs_clarification','awaiting_location'].includes(x)?'warn':'neutral';
const reportTypes:Record<string,{title:string;icon:IconName;tone:'sage'|'water'|'warn'}>={
 shortage:{title:'Low water in source',icon:'water-outline',tone:'water'},
 interruption:{title:'Supply interruption',icon:'git-pull-request-outline',tone:'warn'},
 irrigation:{title:'Irrigation problem',icon:'leaf-outline',tone:'sage'},
 leakage:{title:'Leakage / blockage',icon:'construct-outline',tone:'water'},
 other:{title:'Other issue',icon:'warning-outline',tone:'warn'},
};
export default function App(){
 const base=process.env.EXPO_PUBLIC_API_URL||'http://127.0.0.1:8000';const [token,setToken]=useState('');const [refreshToken,setRefreshToken]=useState('');const api=useMemo(()=>new Api(base,token,refreshToken,(t,r)=>{setToken(t);setRefreshToken(r)}),[base,token,refreshToken]);
 const [profile,setProfile]=useState<any>(null);const [authNotice,setAuthNotice]=useState('');const [lang,setLang]=useState<Language>('en');
 const deviceLanguage=useRef<Language | null>(null);
 const locale=locales[lang];
 const t=(source:string,...values:(string | number)[])=>translate(lang,source,...values);
 const [started,setStarted]=useState(false);const [menuOpen,setMenuOpen]=useState(false);const [addingFarm,setAddingFarm]=useState(false);const [mandiCrop,setMandiCrop]=useState('');const [advisoryFarm,setAdvisoryFarm]=useState('');
 const [page,setPage]=useState('home');const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [villages,setVillages]=useState<Village[]>([]);const [q,setQ]=useState('');const [villageId,setVillageId]=useState('');const [days,setDays]=useState<7|15>(7);const [outlook,setOutlook]=useState<any>(null);const [waterBudget,setWaterBudget]=useState<any>(null);const [lastSync,setLastSync]=useState('');const [cached,setCached]=useState(false);
 const [pickerOpen,setPickerOpen]=useState(false);const [villageResults,setVillageResults]=useState<Village[]|null>(null);const [description,setDescription]=useState('');const [category,setCategory]=useState('shortage');const [consent,setConsent]=useState(false);const [draftKey,setDraftKey]=useState(()=>Date.now()+'-'+Math.random().toString(36).slice(2));const [photo,setPhoto]=useState<string|null>(null);const [complaints,setComplaints]=useState<Complaint[]>([]);const [selected,setSelected]=useState<Complaint|null>(null);const [reply,setReply]=useState('');
 const [editingFarm,setEditingFarm]=useState('');const [farms,setFarms]=useState<any[]>([]);const [crop,setCrop]=useState('');const [area,setArea]=useState('');const [sowing,setSowing]=useState('');const [method,setMethod]=useState('drip');const [coords,setCoords]=useState<{latitude:number;longitude:number}|null>(null);const [et0,setEt0]=useState('');const [kc,setKc]=useState('');const [rain,setRain]=useState('');const [efficiency,setEfficiency]=useState('');const [plan,setPlan]=useState<any>(null);
 const [content,setContent]=useState<any>(null);
 async function work(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn()}catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 useEffect(()=>{load('language').then(value=>{if(!deviceLanguage.current&&isLanguage(value)){deviceLanguage.current=value;setLang(value)}}).catch(()=>{})},[]);
 useEffect(()=>{if(typeof document!=='undefined')document.documentElement.lang=lang},[lang]);
 function selectLanguage(language:Language){
  deviceLanguage.current=language;
  setLang(language);
  void save('language',language).catch(()=>{});
 }
 useEffect(()=>{loadToken().then(value=>{if(value.startsWith('{')){try{const s=JSON.parse(value);setToken(s.access_token);setRefreshToken(s.refresh_token||'')}catch{setToken('')}}else setToken(value)})},[]);
 useEffect(()=>{if(!token)return;work(async()=>{const p=await api.request('/me');if(p.role!=='farmer')throw Error("Use the separate portal for this account role");setProfile(p);if(!deviceLanguage.current&&isLanguage(p.preferences.language))setLang(p.preferences.language);await saveToken(JSON.stringify({access_token:token,refresh_token:refreshToken}));setVillages(await api.request('/villages'));if(p.preferences.village_id)setVillageId(p.preferences.village_id);setFarms(await api.request('/farms'));setComplaints(await api.request('/complaints/mine'));const d=await load('draft:'+p.id);if(d){setDescription(d.description);setCategory(d.category);setDraftKey(d.key);setPhoto(d.photo)}})},[api]);
 useEffect(()=>{if(!villageId||!profile)return;work(async()=>{try{const a=await api.request(`/villages/${villageId}/supply-outlook`);const b=await api.request(`/villages/${villageId}/water-budget?days=${days}`);setOutlook(a);setWaterBudget(b);const sync=new Date().toISOString();setLastSync(sync);setCached(false);await save('supply-outlook-v1:'+profile.id+':'+villageId+':'+days,{a,b,sync})}catch(e){const c=await load('supply-outlook-v1:'+profile.id+':'+villageId+':'+days);if(c){setOutlook(c.a);setWaterBudget(c.b);setLastSync(c.sync);setCached(true)}else throw e}})},[villageId,days,profile]);
 async function submit(){if(!consent)throw Error("Consent required");const ticket=await api.request('/complaints','POST',{village_id:villageId,description,category,consent:true},draftKey);setComplaints(await api.request('/complaints/mine'));setSelected(ticket);if(photo){try{await uploadPhoto(api,ticket.id,photo)}catch(e){setError(t("Ticket saved. Photo requires retry:")+" "+t((e as Error).message))}}setDescription('');setPhoto(null);setDraftKey(Date.now()+'-'+Math.random().toString(36).slice(2));await save('draft:'+profile.id,null);setPage('complaints')}
 useEffect(()=>{
  if(page!=='markets'&&page!=='schemes')return;
  let active=true;
  setContent(null);
  api.request('/'+page).then(value=>{if(active)setContent(value)}).catch(e=>{if(active)setError(e.message)});
  return ()=>{active=false};
 },[api,page]);
 function go(p:string){setMenuOpen(false);setError('');setPage(p);if(p==='markets')setMandiCrop('')}
 const village=villages.find(v=>v.id===villageId);
 const villageLabel=village?`${village.name}, ${village.district}`:villageId?t("Village {0}",villageId):t("Select your village");
 const supplyPeriod=outlook?.outlooks?.find((r:any)=>r.days===days);const storageVals:number[]|null=supplyPeriod?.daily?.length?supplyPeriod.daily.map((d:any)=>d.closing_litres):null;
 const outlookBadge=!outlook?{label:t("Select a village"),tone:'neutral' as const}:cached?{label:t("Cached"),tone:'warn' as const}:supplyPeriod?.enough===true?{label:t("Enough · scenario"),tone:'water' as const}:supplyPeriod?.enough===false?{label:t("Not enough · scenario"),tone:'warn' as const}:{label:t("Insufficient data"),tone:'neutral' as const};
 const outlookMessage=!outlook?t("Choose your village to check water supply."):supplyPeriod?.enough===true?t("Usable supply covers the next {0} days under reviewed assumptions.",days):supplyPeriod?.enough===false?t("Projected shortfall: {0} litres. First shortage: {1}.",supplyPeriod.shortage_litres.toLocaleString(locale),supplyPeriod.first_shortage_date):t("Current usable storage, supply and complete demand inputs are needed. Missing supply is not zero.");

 const titles:Record<string,string>={outlook:t("Water Outlook"),actions:t("Today's Action Card"),farms:t("My Farms"),advisory:t("Crop Advisory"),markets:t("Mandi Prices"),schemes:t("Schemes"),report:t("Submit Report"),complaints:t("My complaints"),settings:t("Profile")};
 const navItems=[
  {key:'home',label:t("Home"),icon:'home-outline',iconActive:'home'},
  {key:'farms',label:t("My Farms"),icon:'leaf-outline',iconActive:'leaf'},
  {key:'assistant',label:t("Chat"),icon:'chatbubble-ellipses-outline',iconActive:'chatbubble-ellipses',prominent:true},
  {key:'markets',label:t("Market"),icon:'trending-up-outline',iconActive:'trending-up'},
  {key:'schemes',label:t("Schemes"),icon:'business-outline',iconActive:'business'},
 ] as const;
 const navActive=['outlook','actions'].includes(page)?'home':page==='advisory'?'farms':page;
 const menuItems:[string,string,IconName][]=[['home',t("Home"),'home-outline'],['outlook',t("Water Outlook"),'water-outline'],['actions',t("Today's Action Card"),'checkmark-done-outline'],['farms',t("My Farms"),'leaf-outline'],['advisory',t("Crop Advisory"),'flower-outline'],['markets',t("Mandi Prices"),'trending-up-outline'],['schemes',t("Schemes"),'business-outline'],['report',t("Submit Report"),'warning-outline'],['complaints',t("My complaints"),'document-text-outline'],['assistant',t("JalSathi assistant"),'chatbubble-ellipses-outline'],['settings',t("Profile"),'person-outline']];
 const showPicker=!villageId||pickerOpen;
 const VillageChip=<Pressable accessibilityRole="button" accessibilityLabel={t("Choose village")} onPress={()=>setPickerOpen(!pickerOpen)} style={s.villageChip}><Icon name="location" size={18}/><Text style={[type.label,{flexShrink:1}]} numberOfLines={1}>{villageLabel}</Text><Icon name={showPicker?'chevron-up':'chevron-down'} size={16} tint={color.textMuted}/></Pressable>;
 const searchVillages=()=>work(async()=>{const found=await api.request<Village[]>('/villages?q='+encodeURIComponent(q.trim()));setVillages(found);setVillageResults(found)});
 const VillagePicker=showPicker?<Card><CardTitle>{t("Choose your village")}</CardTitle><Field label={t("Search village / district / LGD code")} value={q} onChange={setQ} placeholder={t("Type a village, taluka or district")} returnKeyType="search" onSubmitEditing={searchVillages}/><Button title={t("Search directory")} variant="secondary" icon="search-outline" onPress={searchVillages}/>
  {villageResults===null&&<Muted style={{marginTop:space.sm}}>{t("Search by village, taluka, district or LGD code. Matching villages will appear here.")}</Muted>}
  {(villageResults||[]).slice(0,20).map(v=><Pressable key={v.id} accessibilityRole="button" style={[s.village,villageId===v.id&&{backgroundColor:color.bgAlt}]} onPress={()=>work(async()=>{setVillageId(v.id);setPickerOpen(false);await api.request('/me','PATCH',{village_id:v.id})})}><Icon name="location-outline" size={20} tint={villageId===v.id?color.green:color.textMuted}/><View style={{flex:1}}><Text style={type.heading}>{v.name}</Text><Muted>{v.taluka} · {v.district} · {v.id}</Muted></View>{villageId===v.id&&<Icon name="checkmark-circle" size={22}/>}</Pressable>)}
  {villageResults!==null&&!villageResults.length&&<EmptyState icon="location-outline" title={t("No village matches \"{0}\"",q.trim())} hint={t("Check the spelling, or search by taluka, district or LGD code.")}/>}</Card>:null;
 const villageBar=<Pressable accessibilityRole="button" onPress={()=>go('home')} style={s.chipBar}><Icon name="location" size={18}/><Text style={[type.label,{flex:1}]} numberOfLines={1}>{village?t("Village: {0}",village.name):t("No village selected · choose one on Home")}</Text><Icon name="chevron-forward" size={16} tint={color.textMuted}/></Pressable>;
 const quotes:any[]=Array.isArray(content?.quotes)?content.quotes:[];
 const mandiCrops=[...new Set(quotes.map((r:any)=>r.payload.commodity).filter(Boolean))];
 const mandiRows=quotes.filter((r:any)=>!mandiCrop||r.payload.commodity===mandiCrop);
 const mandiDate=quotes.map((r:any)=>String(r.payload.source_date||'')).sort().pop();
 const farmFormOpen=!farms.length||addingFarm||!!editingFarm;
 const activeFarm=farms.find(f=>f.id===advisoryFarm)||farms[0];

 const languagePicker=<View style={s.languagePicker} accessibilityRole="radiogroup" accessibilityLabel={t('Language')}>
  {(Object.keys(languageNames) as Language[]).map(language=><Pressable key={language}
   accessibilityRole="radio" accessibilityState={{checked:lang===language}}
   accessibilityLabel={languageNames[language]} onPress={()=>selectLanguage(language)}
   style={[s.langPill,lang===language&&{backgroundColor:color.sage,borderColor:color.green}]}>
   <Text style={[type.label,{color:color.greenDark}]}>{languageNames[language]}</Text>
  </Pressable>)}
 </View>;

 if(!profile&&!started)return <LanguageContext.Provider value={lang}><View style={s.root}><ScrollView contentContainerStyle={[s.container,{paddingTop:72,alignItems:'center'}]}>
  <Logo size={92}/><Text style={s.splashBrand}>JalSathi</Text><Text style={s.splashTag}>{t("Maharashtra · Water & Farming")}</Text>
  <View style={{width:'100%',marginTop:space.xl}}><FarmScene/></View>
  <View style={{width:'100%',marginTop:space.xl}}><Button title={t("Get Started")} icon="arrow-forward" iconRight onPress={()=>setStarted(true)}/>{languagePicker}</View>
  <View style={{flexDirection:'row',gap:6,marginTop:space.lg}}><View style={[s.pageDot,{backgroundColor:color.green,width:20}]}/><View style={[s.pageDot,{backgroundColor:color.water}]}/><View style={[s.pageDot,{backgroundColor:color.border}]}/></View>
 </ScrollView></View></LanguageContext.Provider>;

 const chatOpen=!!profile&&page==='assistant';
 const keyboardBehavior=Platform.select({ios:'padding',android:'height'} as const);
 return <LanguageContext.Provider value={lang}><KeyboardAvoidingView style={s.root} enabled={chatOpen} behavior={keyboardBehavior}>
  {profile&&<View style={s.top}>
   <Pressable accessibilityRole="button" accessibilityLabel={t("Open menu")} onPress={()=>setMenuOpen(true)} style={s.menuBtn}><Icon name="menu" size={24} tint={color.text}/></Pressable>
   <View style={s.brandRow}><Logo size={30}/><Text style={s.brand}>JalSathi</Text></View>
   <Pressable accessibilityRole="button" accessibilityLabel={t("Profile")} accessibilityState={{selected:page==='settings'}} onPress={()=>go('settings')} style={[s.menuBtn,s.profileBtn,page==='settings'&&s.profileActive]}><Icon name={page==='settings'?'person':'person-outline'} size={22}/></Pressable>
  </View>}
  {profile&&<View style={chatOpen?s.chatPane:s.hidden}>
   <AssistantChat key={JSON.stringify([profile.id,villageId,lang])} active={chatOpen} api={api} villageId={villageId} villageLabel={villageLabel} language={lang} days={days} onChooseVillage={()=>{setPickerOpen(true);go('home')}}/>
  </View>}
  {!chatOpen&&<ScrollView contentContainerStyle={[s.container,profile&&s.signedInContainer]} keyboardShouldPersistTaps="handled">
  {languagePicker}
  {busy&&<Text accessibilityLiveRegion="polite" style={[type.small,{marginTop:space.sm}]}>{t("Connecting…")}</Text>}{error?<Notice tone="error">{t(error)}</Notice>:null}
  {!profile?<AuthForm api={api} onAuthenticated={(session,created)=>{setError('');setAuthNotice(created?'Account created. Welcome to JalSathi.':'');setRefreshToken(session.refresh_token||'');setToken(session.access_token)}}/>:<>
  {authNotice?<Notice tone="info">{t(authNotice)}</Notice>:null}
  {page!=='home'&&<><View style={{height:space.lg}}/><ScreenHeader title={titles[page]||page} onBack={()=>go('home')} right={page==='farms'?<Pressable accessibilityRole="button" accessibilityLabel={t("Add farm")} onPress={()=>{setEditingFarm('');setCrop('');setArea('');setSowing('');setAddingFarm(true)}} style={s.plusBtn}><Icon name="add" size={24} tint="#fff"/></Pressable>:undefined}/>{!['outlook','actions','farms','report'].includes(page)&&villageBar}</>}

  {page==='home'&&<>
   <View style={{marginTop:space.lg}}><Text style={type.display}>{t('Hello, {0}!',String(profile.email||'farmer').split('@')[0])}</Text><Text style={[type.body,{color:color.textMuted,marginTop:space.xs}]}>{t("Get local water insights, crop guidance and government support.")}</Text></View>
   <View style={{marginTop:space.md}}>{VillageChip}</View>
   {VillagePicker}
   <Pressable accessibilityRole="button" accessibilityLabel={t("Open water outlook")} onPress={()=>go('outlook')}><Card>
    <View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:space.sm}}><Text style={type.heading}>{t("Water Outlook")} <Text style={type.small}>{t('(Next {0} Days)',days)}</Text></Text><Badge label={outlookBadge.label} tone={outlookBadge.tone}/></View>
    <View style={{flexDirection:'row',alignItems:'center',gap:space.md,marginTop:space.md}}>
     <View style={[s.rowIconBig,{backgroundColor:color.waterBg}]}><Icon name="water" size={28} tint={color.water}/></View>
     <View style={{flex:1}}><Text style={s.bigNumber}>{supplyPeriod?.enough===true?t("Enough"):supplyPeriod?.enough===false?t("Not enough"):'—'}</Text><Muted>{outlookMessage}</Muted></View>
     {storageVals&&<Sparkline values={storageVals}/>}</View></Card></Pressable>
   <View style={{flexDirection:'row',gap:space.md}}>
    <Card style={s.tile}><View style={{flexDirection:'row',alignItems:'center',gap:space.sm}}><Icon name="partly-sunny-outline" size={26} tint={color.warn}/><View><Muted>{t("Temperature")}</Muted><Text style={[type.heading,{color:color.textMuted}]}>{t("Not available")}</Text></View></View></Card>
    <Card style={s.tile}><View style={{flexDirection:'row',alignItems:'center',gap:space.sm}}><Icon name="rainy-outline" size={26} tint={color.water}/><View><Muted>{t("Rainfall")}</Muted><Text style={[type.heading,{color:color.textMuted}]}>{t("Not available")}</Text></View></View></Card></View>
   <Muted style={{marginTop:-space.xs,marginBottom:space.sm}}>{t("Weather is shown only when a dated, reviewed weather record exists for your farm.")}</Muted>
   <Button title={t("Today's Action Card")} icon="arrow-forward" iconRight onPress={()=>go('actions')}/></>}

  {page==='outlook'&&<>
   <Segmented value={days} onChange={setDays} options={[{label:t("7 Days"),value:7},{label:t("15 Days"),value:15}]}/>
   <Card><Text style={[type.heading,{marginBottom:space.md}]}>{t('Village: {0}',village?`${village.name}, ${village.district}`:t('not selected'))}</Text>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:space.md}}>
     <View style={{flexDirection:'row',alignItems:'center',gap:space.sm,flex:1}}><View style={[s.rowIconBig,{backgroundColor:color.waterBg}]}><Icon name="water" size={28} tint={color.water}/></View><View><Muted>{t("Projected shortfall")}</Muted><Text style={s.bigNumber}>{supplyPeriod?.shortage_litres!=null?supplyPeriod.shortage_litres.toLocaleString(locale)+' L':'—'}</Text></View></View>
    </View>
    {storageVals?<View style={{marginTop:space.lg}}><LineChart values={storageVals} labels={supplyPeriod.daily.map((d:any)=>shortDay(d.date,locale))}/></View>:<View style={{marginTop:space.md}}><Notice tone="warn">{outlookMessage}</Notice></View>}
    <Muted style={{marginTop:space.sm}}>{cached?(""+t("Cached record ·")+" "):''}{t("Last sync:")} {lastSync?new Date(lastSync).toLocaleString(locale):t("No successful synchronization")}</Muted></Card>
   <Card tone="sage"><View style={{flexDirection:'row',gap:space.sm,alignItems:'center',marginBottom:space.xs}}><Icon name="information-circle-outline" size={20}/><Text style={type.heading}>{t("Interpretation")}</Text></View><Text style={type.body}>{outlookMessage}</Text><Muted style={{marginTop:space.xs}}>{t("Reviewed supply-and-demand scenario, not a measured future delivery guarantee. Chart shows projected closing storage in litres.")}</Muted></Card>
   <Data value={outlook||{status:'unavailable',reason:t("Select a village")}} bare/>
   <Card><CardTitle>{t("Water budget · litres")}</CardTitle><Data value={waterBudget||{status:'unavailable'}}/><Muted>{t("Household and agriculture remain separate. Missing supply does not mean zero supply.")}</Muted></Card></>}

  {page==='actions'&&<>
   <Muted style={{marginBottom:space.sm}}>{t("Recommended actions for your farm based on current water and crop conditions.")}</Muted>
   <Card tone="water"><View style={{flexDirection:'row',alignItems:'center',gap:space.md}}><View style={[s.rowIconBig,{backgroundColor:color.bg}]}><Icon name="water" size={26} tint={color.water}/></View><View style={{flex:1}}><View style={{flexDirection:'row',alignItems:'center',gap:space.sm,flexWrap:'wrap'}}><Text style={type.heading}>{t("Water outlook")}</Text><Badge label={outlookBadge.label} tone={outlookBadge.tone}/></View><Text style={[type.body,{marginTop:space.xs}]}>{outlookMessage}</Text></View></View></Card>
   <Card tone="sage"><ListRow flat icon="water-outline" title={t("Irrigation")} subtitle={t("Open your farms and dated irrigation estimates")} onPress={()=>go('farms')}/></Card>
   <Card tone="sage"><ListRow flat icon="trending-up-outline" title={t("Mandi opportunity")} subtitle={t("Compare dated market quotes with their sources")} onPress={()=>go('markets')}/></Card>
   <Card tone="warn"><ListRow flat icon="business-outline" title={t("Government scheme")} subtitle={t("Official notices and required documents")} tone="warn" onPress={()=>go('schemes')}/></Card>
   <Card><ListRow icon="warning-outline" title={t("Submit report")} subtitle={t("Tell JalSathi about a water problem")} onPress={()=>go('report')}/><ListRow icon="document-text-outline" title={t("My complaints")} subtitle={t("Track your reports and their progress")} onPress={()=>go('complaints')}/><ListRow icon="chatbubble-ellipses-outline" title={t("JalSathi assistant")} subtitle={t("Ask questions answered from saved evidence")} onPress={()=>go('assistant')}/></Card></>}

  {page==='farms'&&<>
   {farms.map((f,i)=><Card key={f.id}><View style={{flexDirection:'row',gap:space.md}}><View style={s.farmIcon}><Icon name="leaf" size={24}/></View><View style={{flex:1}}>
    <Text style={type.heading}>{f.details.crop} · {f.details.area_ha} ha</Text><Muted>{t("Farm")} {i+1}</Muted>
    <View style={{marginTop:space.sm,gap:2}}><Text style={type.body}>{t("Sowing date:")} {f.details.sowing_date}</Text><Text style={type.body}>{t("Irrigation:")} {t(cap(String(f.details.irrigation_method)))}</Text></View>
    <View style={{flexDirection:'row',gap:space.sm,flexWrap:'wrap',marginTop:space.sm}}><View style={{flex:1,minWidth:130}}><Button title={t("Edit farm")} variant="secondary" onPress={()=>{setAddingFarm(false);setEditingFarm(f.id);setCrop(f.details.crop);setArea(String(f.details.area_ha));setSowing(f.details.sowing_date);setMethod(f.details.irrigation_method);setVillageId(f.village_id);setCoords(f.details.latitude!=null?{latitude:f.details.latitude,longitude:f.details.longitude}:null)}}/></View><View style={{flex:1,minWidth:130}}><Button title={t("Crop advisory")} variant="secondary" onPress={()=>{setAdvisoryFarm(f.id);go('advisory')}}/></View></View>
    <Button title={t("View dated irrigation plan")} variant="secondary" onPress={()=>work(async()=>setPlan(await api.request(`/farms/${f.id}/irrigation-plan?days=${days}`)))}/></View></View></Card>)}
   {!farms.length&&<Card><EmptyState icon="leaf-outline" title={t("No farms yet")} hint={t("Add your first farm below to get crop-stage irrigation estimates.")}/></Card>}
   {farmFormOpen&&<Card><CardTitle>{editingFarm?t("Edit farm"):t("Add a farm")}</CardTitle>
    <Field label={t("Crop")} value={crop} onChange={setCrop}/><Field label={t("Area (hectares)")} value={area} onChange={setArea}/><Field label={t("Sowing date YYYY-MM-DD")} value={sowing} onChange={setSowing}/>
    <Text style={[type.label,{marginTop:space.sm,marginBottom:6}]}>{t("Irrigation method")}</Text><View style={s.wrap}>{['drip','sprinkler','surface'].map(m=><Chip key={m} label={t(cap(m))} active={method===m} onPress={()=>setMethod(m)}/>)}</View>
    <Button title={t("Use device coordinates (permission required)")} variant="secondary" icon="navigate-outline" onPress={()=>work(async()=>{const p=await Location.requestForegroundPermissionsAsync();if(p.status!=='granted')throw Error("Location permission not granted");const c=await Location.getCurrentPositionAsync({});setCoords({latitude:c.coords.latitude,longitude:c.coords.longitude})})}/>
    {coords&&<Muted>{t('Farmer-reported coordinates: {0}, {1}. Village association remains explicit.',coords.latitude,coords.longitude)}</Muted>}
    <Button title={editingFarm?t("Save farm changes"):t("Save farm")} onPress={()=>work(async()=>{await api.request(editingFarm?'/farms/'+editingFarm:'/farms',editingFarm?'PATCH':'POST',{village_id:villageId,crop,area_ha:Number(area),sowing_date:sowing,irrigation_method:method,...coords});setFarms(await api.request('/farms'));setEditingFarm('');setAddingFarm(false)})}/>
    {(addingFarm||editingFarm)&&farms.length>0?<Button title={t("Cancel")} variant="ghost" onPress={()=>{setAddingFarm(false);setEditingFarm('')}}/>:null}</Card>}
   {plan&&<Data value={plan}/>}
   <Card><CardTitle>{t("Irrigation scenario")}</CardTitle><Muted>{t("Enter explicit assumptions. This calculator does not claim measured weather or reviewed agronomy.")}</Muted>
    <Field label={t("ET0 (mm/day)")} value={et0} onChange={setEt0}/><Field label={t("Crop-stage Kc")} value={kc} onChange={setKc}/><Field label={t("Effective rain (mm/day)")} value={rain} onChange={setRain}/><Field label={t("Application efficiency (0–1)")} value={efficiency} onChange={setEfficiency}/>
    <Button title={t("Calculate daily requirement")} onPress={()=>work(async()=>{if(![area,et0,kc,rain,efficiency].every(x=>x.trim()))throw Error("All scenario assumptions are required");setPlan(await api.request('/calculations/irrigation','POST',{area_ha:Number(area),et0:Number(et0),kc:Number(kc),effective_rain:Number(rain),efficiency:Number(efficiency),soil_contribution:0}))})}/></Card></>}

  {page==='advisory'&&<>
   {!farms.length?<Card><EmptyState icon="flower-outline" title={t("Add a farm first")} hint={t("Crop advice is tied to the crop and sowing date of one of your farms.")}/><Button title={t("Go to My Farms")} onPress={()=>go('farms')}/></Card>:<>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:space.sm,paddingVertical:space.xs}}>{farms.map(f=><Chip key={f.id} label={f.details.crop} active={activeFarm?.id===f.id} onPress={()=>setAdvisoryFarm(f.id)}/>)}</ScrollView>
    <Card><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center',gap:space.sm}}><Text style={type.heading}>{t("Current stage")}</Text><Badge label={plan?.daily?.[0]?.crop_stage?cap(String(plan.daily[0].crop_stage)):t("Not available")} tone={plan?.daily?.[0]?.crop_stage?'good':'neutral'}/></View>
     <Muted style={{marginTop:space.xs}}>{activeFarm?t("{0} · sown {1}",activeFarm.details.crop,activeFarm.details.sowing_date):''}</Muted>
     <Button title={t("Check crop-stage plan")} icon="refresh-outline" onPress={()=>work(async()=>setPlan(await api.request(`/farms/${activeFarm.id}/irrigation-plan?days=${days}`)))}/></Card>
    <Card tone="sage"><View style={{flexDirection:'row',gap:space.sm,alignItems:'center',marginBottom:space.xs}}><Icon name="flower-outline" size={20}/><Text style={type.heading}>{t("Advisory")}</Text></View>
     <Text style={type.body}>{plan?.status&&plan.status!=='unavailable'?t("Dated crop-stage water requirement from your farm record:"):t("No reviewed crop advice is published for this crop yet. Check the crop-stage plan to see its stage and water requirement when reviewed inputs exist.")}</Text></Card>
    {plan&&<Data value={plan}/>}</>}</>}

  {page==='report'&&<>
   <Text style={[type.heading,{marginBottom:space.xs}]}>{t("Select Report Type")}</Text>
   {categories.map(c=><RadioCard key={c} icon={(reportTypes[c]||reportTypes.other).icon} title={t(reportTypes[c].title)} tone={(reportTypes[c]||reportTypes.other).tone} selected={category===c} onPress={()=>setCategory(c)}/>)}
   <Card style={{marginTop:space.md}}><CardTitle>{t("Report details")}</CardTitle><Muted>{t("Reports go to JalSathi review. Acceptance and service progress are separate.")}</Muted>
   <Field label={t("Problem description")} multiline value={description} onChange={setDescription} placeholder={t("Describe the water problem")}/>
   <Button title={t("Select report photo")} variant="secondary" icon="camera-outline" onPress={()=>work(async()=>{const r=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:.7});if(!r.canceled)setPhoto(r.assets[0].uri)})}/>
   {photo&&<><Image source={{uri:photo}} style={{height:160,borderRadius:radius.input,marginVertical:space.sm}}/><Muted>{t("The photo is uploaded privately and decoded, inspected and re-encoded after the ticket is saved. Officials receive only reviewer-approved photos.")}</Muted></>}
   <View style={[s.row,{marginVertical:space.md}]}><Switch value={consent} onValueChange={setConsent} trackColor={{true:color.green,false:color.border}}/><Text style={[type.small,{flex:1}]}>{t("I agree to submit this report for review.")}</Text></View>
   <Button title={t("Save draft on this device")} variant="secondary" icon="save-outline" onPress={()=>work(async()=>save('draft:'+profile.id,{description,category,key:draftKey,photo}))}/>
   <Button title={t("Review & submit report")} icon="arrow-forward" iconRight onPress={()=>work(submit)}/>
   <Muted>{t("A draft is not submitted until the API returns a ticket. Retries reuse the same submission key.")}</Muted></Card></>}

  {page==='complaints'&&<Card><CardTitle right={<Button title={t("Refresh tickets")} variant="secondary" onPress={()=>work(async()=>setComplaints(await api.request('/complaints/mine')))}/>}>{t("Tickets")}</CardTitle>
   {complaints.map(c=><Pressable accessibilityRole="button" style={[s.village,selected?.id===c.id&&{backgroundColor:color.bgAlt}]} key={c.id} onPress={()=>setSelected(c)}><View style={{flex:1,gap:space.xs}}><Text style={type.heading}>{c.description}</Text><View style={{flexDirection:'row',gap:space.sm,flexWrap:'wrap'}}><Badge label={t(cap(c.review_status))} tone={statusTone(c.review_status)}/><Badge label={(""+t("Service demo:")+" ")+t(cap(c.service_status))} tone={statusTone(c.service_status)}/></View></View><Icon name="chevron-forward" size={18} tint={color.textMuted}/></Pressable>)}
   {!complaints.length&&<EmptyState icon="document-text-outline" title={t("No submitted tickets")} hint={t("Reports you send will appear here with their progress.")}/>}
   {selected&&<View style={{marginTop:space.lg}}><Text style={[type.label,{color:color.textMuted}]}>{t("Ticket")} {selected.id}</Text><Attachments api={api} complaintId={selected.id} photo={photo}/>
    <Text style={[type.heading,{marginTop:space.md}]}>{t("Action timeline")}</Text>
    {selected.timeline.map((e,i)=><View style={s.timeline} key={i}><View style={s.dot}/><View style={{flex:1}}><Text style={type.label}>{cap(e.kind).replace(':',' · ')}</Text><Text style={type.body}>{e.note}</Text><Muted>{e.created_at}</Muted></View></View>)}
    <Field label={t("Reply to a request for information")} value={reply} onChange={setReply}/><Button title={t("Send clarification")} onPress={()=>work(async()=>{const c=await api.request(`/complaints/${selected.id}/messages`,'POST',{text:reply,village_id:villageId||null});setSelected(c);setReply('');setComplaints(await api.request('/complaints/mine'))})}/></View>}</Card>}

  {page==='markets'&&<>
   <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:space.sm,paddingVertical:space.xs}}><Chip label={t("All crops")} active={!mandiCrop} onPress={()=>setMandiCrop('')}/>{mandiCrops.map(c=><Chip key={c} label={c} active={mandiCrop===c} onPress={()=>setMandiCrop(c)}/>)}</ScrollView>
   <Card style={{padding:0,overflow:'hidden'}}>
    <View style={s.tHead}><Text style={[s.th,{flex:1.3}]}>{t("Mandi")}</Text><Text style={[s.th,{flex:1.2,textAlign:'right'}]}>{t("Price")}</Text><Text style={[s.th,{width:64,textAlign:'right'}]}>{t("Change")}</Text></View>
    {mandiRows.slice(0,15).map((r:any)=><View key={r.id} style={s.tRow}><View style={{flex:1.3}}><Text style={type.heading}>{r.payload.market}</Text><Muted>{[r.payload.commodity,r.payload.variety].filter(Boolean).join(' · ')}</Muted></View><View style={{flex:1.2,alignItems:'flex-end'}}><Text style={type.heading}>{r.payload.price}</Text><Muted>{r.payload.units} · {r.payload.source_date}</Muted></View><Text style={[type.body,{width:64,textAlign:'right',color:color.textMuted}]}>—</Text></View>)}
    {!mandiRows.length&&<EmptyState icon="trending-up-outline" title={t("No dated quotes yet")} hint={t("Quotes appear only when a market response contains dated prices. Nothing is estimated.")}/>}</Card>
   <Card tone="water" style={{flexDirection:'row',gap:space.sm,alignItems:'center'}}><Icon name="information-circle-outline" size={20} tint={color.water}/><Text style={[type.small,{flex:1,color:color.text}]}>{mandiDate?t("Latest available quote date is {0}. See each row for its own quote date.",mandiDate):t("Quotes retain the original market, date, variety and units.")}</Text></Card>
   <MarketTools api={api}/>
   <Button title={t("Open MSAMB official reports")} variant="secondary" icon="open-outline" onPress={()=>Linking.openURL('https://www.msamb.com/ApmcDetail/APMCPriceInformation')}/></>}

  {page==='schemes'&&<Card><CardTitle>{t("Official notices")}</CardTitle><Notices api={api} villageId={villageId}/>{content&&<Data value={content}/>}</Card>}

  {page==='settings'&&<><Card><CardTitle>{t("Profile & privacy")}</CardTitle><View style={s.row}><View style={s.avatar}><Icon name="person" size={26}/></View><View style={{flex:1}}><Text style={type.heading}>{profile.email}</Text><Muted>{t("Farmer account")}</Muted></View></View><PrivacyTools api={api}/><Muted>{t("Last successful sync:")} {lastSync||'unavailable'}</Muted>
   <Button title={t("Save language preference")} onPress={()=>work(async()=>{await api.request('/me','PATCH',{language:lang})})}/>
   <Button title={t("Sign out & clear native session")} variant="secondary" icon="log-out-outline" onPress={()=>work(async()=>{if(refreshToken){try{await api.request('/auth/logout','POST',{refresh_token:refreshToken})}catch{}}await saveToken('');setRefreshToken('');setToken('');setProfile(null);setPage('home');setMenuOpen(false);setSelected(null);setComplaints([]);setFarms([]);setOutlook(null);setWaterBudget(null)})}/></Card></>}
  </>}
  <Text style={s.footer}>{t("JalSathi · Evidence, dates and assumptions stay visible.")}{profile?(" "+t("Officials actions are a demonstration.")+""):''}</Text></ScrollView>}
  {profile&&<View style={s.navWrap}><View style={s.navInner}><BottomNav items={navItems} active={navActive} onSelect={go}/></View></View>}
  {profile&&menuOpen&&<View style={StyleSheet.absoluteFill}><Pressable accessibilityRole="button" accessibilityLabel={t("Close menu")} onPress={()=>setMenuOpen(false)} style={s.backdrop}/><View style={s.drawer}>
   <View style={{flexDirection:'row',alignItems:'center',gap:space.sm,marginBottom:space.lg}}><Logo size={34}/><Text style={s.brand}>JalSathi</Text></View>
   {menuItems.map(([key,label,icon])=><Pressable key={key} accessibilityRole="menuitem" onPress={()=>go(key)} style={[s.menuItem,page===key&&{backgroundColor:color.sage}]}><Icon name={icon} size={22} tint={page===key?color.green:color.textMuted}/><Text style={[type.heading,{fontWeight:page===key?'700':'500'}]}>{label}</Text></Pressable>)}</View></View>}
 </KeyboardAvoidingView></LanguageContext.Provider>
}
const s=StyleSheet.create({
 root:{flex:1,backgroundColor:color.bg},
 container:{padding:space.lg,paddingTop:44,maxWidth:560,width:'100%',alignSelf:'center',paddingBottom:space.xxl},
 signedInContainer:{paddingTop:0},
 top:{width:'100%',maxWidth:560,alignSelf:'center',paddingTop:Platform.OS==='web'?space.md:44,paddingHorizontal:space.lg,paddingBottom:space.xs,flexDirection:'row',alignItems:'center',gap:space.sm},
 brandRow:{flexDirection:'row',alignItems:'center',gap:space.sm,flex:1},
 menuBtn:{width:44,height:44,alignItems:'center',justifyContent:'center'},
 profileBtn:{backgroundColor:color.sage,borderRadius:radius.pill,borderWidth:1,borderColor:color.border},
 profileActive:{borderColor:color.green},
 chatPane:{flex:1,minHeight:0},
 hidden:{display:'none'},
 brand:{fontSize:24,fontWeight:'800',color:color.greenDark,fontFamily:font,letterSpacing:-.3},
 splashBrand:{fontSize:40,fontWeight:'800',color:color.greenDark,fontFamily:font,letterSpacing:-.8,marginTop:space.md},
 splashTag:{fontSize:15,color:color.text,fontFamily:font,marginTop:space.xs},
 pageDot:{height:6,width:6,borderRadius:3},
 languagePicker:{flexDirection:'row',flexWrap:'wrap',gap:space.xs,justifyContent:'flex-end',marginVertical:space.xs},
 langPill:{flexDirection:'row',alignItems:'center',gap:6,backgroundColor:color.bg,borderWidth:1,borderColor:color.border,paddingVertical:8,paddingHorizontal:12,borderRadius:radius.pill},
 villageChip:{flexDirection:'row',alignItems:'center',gap:space.sm,alignSelf:'flex-start',maxWidth:'100%',backgroundColor:color.bg,borderWidth:1,borderColor:color.border,borderRadius:radius.pill,paddingVertical:9,paddingHorizontal:14},
 chipBar:{flexDirection:'row',alignItems:'center',gap:space.sm,backgroundColor:color.sage,borderRadius:radius.pill,paddingVertical:10,paddingHorizontal:14,marginBottom:space.sm},
 village:{flexDirection:'row',alignItems:'center',gap:space.md,paddingVertical:space.md,paddingHorizontal:space.sm,borderBottomWidth:1,borderBottomColor:color.border,borderRadius:radius.input},
 farmIcon:{width:48,height:48,borderRadius:radius.input,backgroundColor:color.sage,alignItems:'center',justifyContent:'center'},
 plusBtn:{width:44,height:44,borderRadius:22,backgroundColor:color.green,alignItems:'center',justifyContent:'center'},
 rowIconBig:{width:52,height:52,borderRadius:26,alignItems:'center',justifyContent:'center'},
 bigNumber:{fontSize:28,fontWeight:'800',color:color.text,fontFamily:font,letterSpacing:-.4},
 tile:{flex:1,marginVertical:space.sm},
 avatar:{width:48,height:48,borderRadius:24,backgroundColor:color.sage,alignItems:'center',justifyContent:'center'},
 row:{flexDirection:'row',gap:space.md,alignItems:'center'},
 wrap:{flexDirection:'row',gap:space.sm,flexWrap:'wrap'},
 timeline:{flexDirection:'row',gap:space.md,paddingVertical:space.sm},
 dot:{width:10,height:10,borderRadius:5,backgroundColor:color.green,marginTop:6},
 tHead:{flexDirection:'row',backgroundColor:color.sage,paddingVertical:space.md,paddingHorizontal:space.lg},
 th:{fontSize:13,fontWeight:'700',color:color.greenDark,fontFamily:font},
 tRow:{flexDirection:'row',alignItems:'center',paddingVertical:space.md,paddingHorizontal:space.lg,borderTopWidth:1,borderTopColor:color.border},
 footer:{fontSize:11,lineHeight:18,color:color.textMuted,marginTop:space.xl,textAlign:'center',fontFamily:font},
 navWrap:{borderTopWidth:1,borderTopColor:color.border,backgroundColor:color.bg},
 navInner:{width:'100%',maxWidth:560,alignSelf:'center'},
 backdrop:{...StyleSheet.absoluteFill,backgroundColor:'rgba(23,35,29,.4)'},
 drawer:{position:'absolute',left:0,top:0,bottom:0,width:290,maxWidth:'82%',backgroundColor:color.bg,padding:space.lg,paddingTop:52},
 menuItem:{flexDirection:'row',alignItems:'center',gap:space.md,paddingVertical:space.md,paddingHorizontal:space.md,borderRadius:radius.input},
});
