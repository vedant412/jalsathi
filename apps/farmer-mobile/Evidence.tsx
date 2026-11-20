import {useTranslation} from './i18n';
import React from 'react';
import {View,Text,Pressable,Linking} from 'react-native';
import {color,space,type} from './theme';
import {Card,Badge,DepthChart,EmptyState,Icon} from './ui';

const text=type.body;
const title=type.heading;
function Source({source,date}:{source?:string;date?:string}){
 const {t}=useTranslation();return <View style={{marginTop:space.xs}}>{date&&<Text style={type.small}>{t("Source date:")} {date}</Text>}{source&&<Pressable accessibilityRole="link" onPress={()=>{if(source.startsWith('https://'))Linking.openURL(source)}}><Text style={[type.small,{color:color.green,textDecorationLine:'underline'}]}>{t("Source:")} {source}</Text></Pressable>}</View>}
function Block({children,tone='alt'}:{children:React.ReactNode;tone?:'alt'|'water'|'plain'}){return <Card tone={tone} style={{marginVertical:space.xs}}>{children}</Card>}
function Fact({label,value}:{label:string;value:string}){return <View style={{flexDirection:'row',justifyContent:'space-between',gap:space.md,paddingVertical:space.xs}}><Text style={[type.small,{flexShrink:1}]}>{label}</Text><Text style={[type.label,{flexShrink:1,textAlign:'right'}]}>{value}</Text></View>}
const shortDay=(d:string,locale:string)=>{const t=new Date(d);return isNaN(+t)?String(d).slice(-5):t.toLocaleDateString(locale,{day:'numeric',month:'short'})};

export function Evidence({value,bare=false}:{value:any;bare?:boolean}){
 const {t,locale}=useTranslation();
 if(!value)return <EmptyState title={t("Information unavailable")} hint={t("Nothing has been published for this view yet.")}/>;
 if(value.budget||value.outlook)return <View>
  {value.weather&&<Block><Text style={title}>{t("Current weather near")} {value.village?.name}</Text>
   <Text style={text}>{value.weather.status==='current'?(t("{0} {1} · {2} {3} precipitation over the preceding {4} minutes · modelled estimate",value.weather.temperature,value.weather.temperature_unit,value.weather.precipitation,value.weather.precipitation_unit,value.weather.interval_seconds/60)):value.weather.reason}</Text>
   <Source source={value.weather.source} date={value.weather.as_of}/>
  </Block>}
  {value.supply_horizons?.length>0&&<Block><Text style={title}>{t("Village water supply outlooks")}</Text>{value.supply_horizons.map((row:any)=><Fact key={row.days} label={t("{0} days",row.days)} value={row.verdict==='enough'?t("Enough under reviewed assumptions"):row.verdict==='not_enough'?t("Projected shortfall of {0} litres",row.shortage_litres.toLocaleString(locale)):t("Insufficient reviewed data")}/>)}</Block>}
  <Evidence value={value.outlook} bare={bare}/><Evidence value={value.budget} bare={bare}/>
  {value.groundwater_outlook?.daily?.length>0&&<Evidence value={value.groundwater_outlook} bare={bare}/>}
  {value.market_quotes?.length>0&&<Evidence value={{quotes:value.market_quotes.map((quote:any)=>({id:quote.record_id,payload:quote}))}}/>}
  {value.local_notices?.map((notice:any)=><Block key={notice.id}><Text style={title}>{notice.title}</Text><Text style={text}>{notice.passage}</Text><Text style={type.small}>{notice.applicability_note} {t("· Valid until")} {notice.valid_until}</Text><Source source={notice.source} date={notice.source_date}/></Block>)}
  {value.official_documents?.map((d:any)=><Block key={d.record_id}><Text style={text}>{d.passage}</Text><Source source={d.source} date={d.publication_date||d.source_date}/></Block>)}
  {value.scheme_links?.length>0&&<OfficialLinks links={value.scheme_links}/>}
 </View>;
 const issue=value.issued_at?<View style={{flexDirection:'row',gap:space.sm,alignItems:'center',flexWrap:'wrap',marginBottom:space.sm}}><Text style={type.small}>{t("Issued")} {new Date(value.issued_at).toLocaleString(locale,{timeZone:'Asia/Kolkata'})}</Text>{value.freshness==='stale'&&<Badge label={t("Older record")} tone="warn"/>}</View>:null;
 if(value.status==='unavailable'){
  let reason=value.reason||t("Local evidence is not available yet.");
  if(reason.includes('model'))reason=t("A reliable local water outlook is not available yet. No prediction is being shown.");
  if(reason.includes('coefficients')||reason.includes('agronomy'))reason=t("A reviewed crop-water plan is not available for this crop and location.");
  return <Block><View style={{flexDirection:'row',gap:space.sm,alignItems:'center',marginBottom:space.xs}}><Icon name="information-circle-outline" size={20} tint={color.warn}/><Text style={title}>{t("Unavailable")}</Text></View><Text style={text}>{t(reason)}</Text>{issue}</Block>
 }
 if(Array.isArray(value.components))return <Block><Text style={title}>{t('{0}-day sector budget',value.days)}</Text>{value.components.map((c:any)=><View key={c.sector} style={{marginTop:space.md,paddingTop:space.md,borderTopWidth:1,borderTopColor:color.border}}><Text style={[title,{textTransform:'capitalize'}]}>{c.sector}</Text><Fact label={t("Estimated requirement")} value={Number(c.demand_litres).toLocaleString(locale)+(" "+t("litres")+"")}/><Fact label={t("Unmet requirement")} value={c.unmet_litres==null?t("Unavailable"):Number(c.unmet_litres).toLocaleString(locale)+(" "+t("litres · scenario")+"")}/><Text style={type.small}>{c.assumptions}</Text>{c.reference_period&&<Text style={type.small}>{t("Baseline reference:")} {c.reference_period}</Text>}<Source source={c.source} date={c.baseline_recorded_at}/></View>)}<Text style={[type.small,{marginTop:space.md}]}>{value.reason}</Text><Text style={type.small}>{t("Stored baselines are approximate requirements, not fresh daily measurements. Listed sectors do not establish total village coverage.")}</Text></Block>;
 if(Array.isArray(value.daily)&&value.daily.length){
  const depth=value.daily.every((d:any)=>d.groundwater_depth_m_bgl!==undefined);
  if(value.target==='water_supply_sufficiency')return <Block><Text style={title}>{t('{0}-day water supply scenario',value.days)}</Text><Fact label={t("Projected shortage")} value={value.shortage_litres.toLocaleString(locale)+(" "+t("litres")+"")}/>{value.first_shortage_date&&<Fact label={t("First projected shortage")} value={value.first_shortage_date}/>}</Block>;
  const vals:number[]=depth?value.daily.map((d:any)=>Number(d.groundwater_depth_m_bgl)):[];
  const change=depth&&vals.length>1?vals[vals.length-1]-vals[0]:null;
  return <Block tone={depth?'water':'alt'}>{issue}
   <Text style={title}>{t('{0}-day outlook',value.days||value.requested_days||value.daily.length)}</Text>
   {depth&&!bare&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginTop:space.sm}}><View><Text style={type.small}>{t("Estimated depth on day 1")}</Text><Text style={{fontSize:30,fontWeight:'800',color:color.text}}>{vals[0].toFixed(2)} m</Text></View>{change!=null&&<Badge tone={change>0.05?'warn':'good'} label={(change>0?'+':'')+change.toFixed(2)+' '+t('m over {0} days',vals.length)}/>}</View>}
   {depth&&!bare&&<DepthChart values={vals} labels={value.daily.map((d:any)=>shortDay(d.date,locale))} lower={value.daily.map((d:any)=>d.interval_lower_m_bgl??null)} upper={value.daily.map((d:any)=>d.interval_upper_m_bgl??null)}/>}
   {value.daily.map((d:any,i:number)=><View key={d.date||i} style={{paddingVertical:space.sm,borderTopWidth:1,borderTopColor:color.border,marginTop:i===0?space.md:0}}><Text style={title}>{d.date}</Text>{d.groundwater_depth_m_bgl!==undefined?<><Text style={text}>{t("Estimated depth:")} {Number(d.groundwater_depth_m_bgl).toFixed(2)} {t("m below ground")}</Text>{d.interval_lower_m_bgl!=null&&<Text style={type.small}>{t("Estimated range:")} {Number(d.interval_lower_m_bgl).toFixed(2)}–{Number(d.interval_upper_m_bgl).toFixed(2)} m</Text>}</>:<><Text style={text}>{d.crop_stage} {t("· requirement")} {Number(d.requirement_litres).toLocaleString(locale)} {t("litres")}</Text><Text style={type.small}>{t("Crop coefficient")} {d.kc}{t("; effective rain")} {d.effective_rain_mm} {t("mm; reference ET")} {d.et0_mm} mm</Text></>}</View>)}
   {value.total_litres!=null&&<Text style={[title,{marginTop:space.sm}]}>{t("Total:")} {Number(value.total_litres).toLocaleString(locale)} {t("litres")}</Text>}
   <Text style={[type.small,{marginTop:space.sm}]}>{value.limitations||t("Station-supported area information; not a measurement at every farm.")}</Text>{value.soil_assumption&&<Text style={type.small}>{value.soil_assumption}</Text>}</Block>;
 }
 if(value.requirement_litres!==undefined)return <Block tone="water"><Text style={title}>{t("Assumption-based irrigation scenario")}</Text><Text style={{fontSize:28,fontWeight:'800',color:color.text,marginVertical:space.xs}}>{Number(value.requirement_litres).toLocaleString(locale)} {t("litres/day")}</Text><Fact label={t("Gross depth")} value={value.gross_mm+' mm'}/><Fact label={t("Crop ET")} value={value.etc_mm+' mm'}/><Fact label={t("Permitted scenario")} value={Number(value.permitted_litres).toLocaleString(locale)+(" "+t("litres")+"")}/><Fact label={t("Unmet")} value={Number(value.unmet_litres).toLocaleString(locale)+(" "+t("litres")+"")}/><Text style={type.small}>{t("No available water supply or legal allocation is established by this calculator.")}</Text></Block>;
 if(value.documents||value.quotes||value.links)return <View>{value.links?.length>0&&<OfficialLinks links={value.links}/>}
 {value.quotes?.slice(0,10).map((r:any)=><Block key={r.id} tone="plain"><View style={{flexDirection:'row',justifyContent:'space-between',gap:space.md}}><View style={{flex:1}}><Text style={title}>{r.payload.commodity}</Text><Text style={type.small}>{r.payload.market} · {r.payload.variety}</Text></View><Text style={{fontSize:18,fontWeight:'800',color:color.greenDark}}>{r.payload.price} <Text style={type.small}>{r.payload.units}</Text></Text></View><Source source={r.payload.source} date={r.payload.source_date}/></Block>)}{value.documents?.map((r:any)=><Block key={r.id}><Text style={text}>{String(r.payload.passage||t("Read the official source.")).slice(0,1200)}</Text><Source source={r.payload.source} date={r.payload.publication_date||r.payload.source_date}/></Block>)}{value.eligibility_verified===false&&<Text style={type.small}>{t("The scheme authority determines individual eligibility.")}</Text>}{value.reason&&<Text style={type.small}>{value.reason}</Text>}</View>;
 return <Block>{issue}<Text style={text}>{value.reason||value.limitations||t("No supported result is available for this view.")}</Text></Block>
}

function OfficialLinks({links}:{links:{title:string;url:string}[]}){
 const {t}=useTranslation();
 return <Block><Text style={title}>{t("Official scheme links")}</Text>{links.map(link=><Pressable key={link.url} accessibilityRole="link" onPress={()=>Linking.openURL(link.url)}><Text style={[type.body,{color:color.green,textDecorationLine:'underline',marginTop:space.sm}]}>{link.title}</Text></Pressable>)}</Block>;
}
