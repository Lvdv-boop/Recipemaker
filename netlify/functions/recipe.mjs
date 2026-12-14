export const handler=async(event)=>{
 const reply=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
 if(event.httpMethod!=='POST')return reply(405,{error:'POST vereist'});
 const key=process.env.GEMINI_API_KEY, pin=process.env.APP_ACCESS_CODE;
 if(!key||!pin)return reply(503,{error:'Stel GEMINI_API_KEY en APP_ACCESS_CODE in Netlify in.'});
 let b;try{b=JSON.parse(event.body)}catch{return reply(400,{error:'Ongeldige invoer'})}
 if(b.code!==pin)return reply(403,{error:'Onjuiste toegangscode'});
 if(typeof b.prompt!=='string'||b.prompt.length>24000||!Array.isArray(b.images)||b.images.length>4||b.images.some(x=>typeof x.data!=='string'||x.data.length>1000000||!['image/jpeg','image/png','image/webp'].includes(x.mime)))return reply(400,{error:'Invoer te groot of ongeldig'});
 try {
 const base='https://generativelanguage.googleapis.com/v1beta/';
 const headers={'Content-Type':'application/json','x-goog-api-key':key};
 const allowed=['gemini-4-hydrogen','gemini-3.8-flash','gemini-3.5-flash-lite'];
 const available=new Set();let page='';
 do {const r=await fetch(base+'models?pageSize=100'+(page?'&pageToken='+encodeURIComponent(page):''),{headers});if(!r.ok)return reply(502,{error:'Modellen ophalen mislukt (Google '+r.status+').'});const j=await r.json();for(const m of j.models||[])if(m.supportedGenerationMethods?.includes('generateContent'))available.add(m.name);page=j.nextPageToken||'';}while(page);
 const models=allowed.filter(m=>available.has('models/'+m));
 if(!models.length)return reply(503,{error:'Geen ondersteund gratis model gevonden. Gebruik de handmatige route.'});
 const failures=[];
 for(const model of models){
 const res=await fetch(base+'models/'+model+':generateContent',{method:'POST',headers,body:JSON.stringify({contents:[{parts:[{text:b.prompt},...b.images.map(x=>({inline_data:{mime_type:x.mime,data:x.data}}))]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens:8192}})});
 if([404,500,502,503,504].includes(res.status)){failures.push(model+": "+res.status);continue;}
 if(res.status===429)return reply(429,{error:'Gratis AI-limiet bereikt. Probeer later opnieuw.'});
 if(res.status===403)return reply(403,{error:'Google weigert toegang. Controleer gratis toegang in AI Studio; activeer geen facturering.'});
 if(!res.ok)return reply(502,{error:'Google AI niet beschikbaar (status '+res.status+', model '+model+').'});
 const j=await res.json();const t=j.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('');return reply(200,{recipe:JSON.parse(t),model});
 }
 return reply(503,{error:'Alle beschikbare modellen zijn tijdelijk onbereikbaar of niet gevonden. ('+failures.join('; ')+'). Probeer later opnieuw; je invoer blijft behouden.'});
 }catch{return reply(502,{error:'AI-antwoord kon niet worden verwerkt.'})}
};
