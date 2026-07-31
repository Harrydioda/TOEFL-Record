(function(){
  var storageKey='simple-toefl-page-en-v2';
  var defaults=[
    {id:'r1',title:'Academic Passage Practice',subject:'Reading',minutes:30,done:false},
    {id:'l1',title:'Academic Talk Review',subject:'Listening',minutes:25,done:false},
    {id:'w1',title:'Email Writing Practice',subject:'Writing',minutes:20,done:true,completedAt:new Date().toISOString()}
  ];
  function read(){try{return JSON.parse(localStorage.getItem(storageKey))||{tasks:defaults,focusMinutes:20,timer:null}}catch(e){return{tasks:defaults,focusMinutes:20,timer:null}}}
  var data=read();
  if(!Array.isArray(data.vocabulary))data.vocabulary=[];
  if(!Array.isArray(data.performance))data.performance=[];
  if(!data.publicReview||typeof data.publicReview!=='object'||Array.isArray(data.publicReview))data.publicReview={};
  if(!['private','public','both'].includes(data.quizSource))data.quizSource='private';
  if(typeof data.progressPublic!=='boolean')data.progressPublic=false;
  var vocabularyPage=1,vocabularyPageSize=12,vocabularyQuery='',vocabularySort='newest',vocabularyScope='private';
  var reviewIntervals=[1,2,4,7,15,30],reviewSessionSize=20,reviewQueue=[],reviewPosition=0,reviewActive=false;
  var masteredPage=1,masteredPageSize=10,masteredQuery='';
  var wordLookupTimer=null,wordLookupToken=0,wordLookupAudio='',wordLookupCache={},autoMeaningValue='',autoExampleValue='';
  var cloudWriter=null,cloudSaveTimer=null;
  var cloudUser=null,publicVocabulary=[],publicVocabularyState='loading',publicProfiles=[],publicProfileState='loading';
  var publicVocabularyWriter=null,publicVocabularyDeleter=null;
  var performanceSections=[
    {name:'Reading',ratios:['reading.completeWords','reading.dailyLife','reading.academicPassage'],scores:[]},
    {name:'Listening',ratios:['listening.chooseResponse','listening.conversation','listening.announcement','listening.academicTalk'],scores:[]},
    {name:'Speaking',ratios:[],scores:['speaking.listenRepeat','speaking.interview']},
    {name:'Writing',ratios:['writing.buildSentence'],scores:['writing.email','writing.academicDiscussion']}
  ];
  var performanceLabels={
    'reading.completeWords':'Complete the Words','reading.dailyLife':'Read in Daily Life','reading.academicPassage':'Read an Academic Passage',
    'listening.chooseResponse':'Listen and Choose a Response','listening.conversation':'Listen to a Conversation','listening.announcement':'Listen to an Announcement','listening.academicTalk':'Listen to an Academic Talk',
    'speaking.listenRepeat':'Listen and Repeat','speaking.interview':'Take an Interview',
    'writing.buildSentence':'Build a Sentence','writing.email':'Write an Email','writing.academicDiscussion':'Write for an Academic Discussion'
  };
  var vocabularyDataChanged=false;data.vocabulary.forEach(function(card){if(typeof card.example!=='string'){card.example='';vocabularyDataChanged=true}if(typeof card.reviewStage!=='number'){card.reviewStage=0;vocabularyDataChanged=true}if(typeof card.reviewDue!=='number'){card.reviewDue=0;vocabularyDataChanged=true}if(typeof card.reviewCount!=='number'){card.reviewCount=0;vocabularyDataChanged=true}if(typeof card.mastered!=='boolean'){card.mastered=Number(card.reviewStage||0)>=6;if(card.mastered&&!card.masteredAt)card.masteredAt=Date.now();vocabularyDataChanged=true}});
  function save(){try{localStorage.setItem(storageKey,JSON.stringify(data))}catch(e){}if(cloudWriter){clearTimeout(cloudSaveTimer);var snapshot=JSON.parse(JSON.stringify(data));cloudSaveTimer=setTimeout(function(){cloudWriter(snapshot)},700)}}
  if(vocabularyDataChanged)save();
  function esc(value){return String(value).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function toast(message){var el=document.getElementById('toast');el.textContent=message;el.classList.add('show');setTimeout(function(){el.classList.remove('show')},1800)}
  function fetchJson(url){return fetch(url,{headers:{Accept:'application/json'}}).then(function(response){if(!response.ok)throw new Error('Request failed');return response.json()})}
  function translationRequest(text){return fetchJson('https://api.mymemory.translated.net/get?q='+encodeURIComponent(String(text).slice(0,450))+'&langpair=en%7Czh-TW')}
  function translatedText(payload){return payload&&payload.responseData&&payload.responseData.translatedText?String(payload.responseData.translatedText).trim():''}
  function decodeText(value){var area=document.createElement('textarea');area.innerHTML=String(value||'');return area.value}
  function resetWordLookup(){clearTimeout(wordLookupTimer);wordLookupToken++;wordLookupAudio='';autoMeaningValue='';autoExampleValue='';document.getElementById('lookup-panel').hidden=true;document.getElementById('lookup-results').innerHTML='';document.getElementById('lookup-help').hidden=true;document.getElementById('lookup-audio').hidden=true;document.getElementById('lookup-status').classList.remove('loading');document.getElementById('lookup-word').disabled=false;document.getElementById('lookup-word').textContent='Find Meaning & Example'}
  function setGoogleTranslateLink(word){document.getElementById('google-translate-link').href='https://translate.google.com/?sl=en&tl=zh-TW&text='+encodeURIComponent(word)+'&op=translate'}
  function renderLookupPayload(word,payload){
    var panel=document.getElementById('lookup-panel'),results=document.getElementById('lookup-results'),status=document.getElementById('lookup-status'),audio=document.getElementById('lookup-audio');panel.hidden=false;setGoogleTranslateLink(word);wordLookupAudio=payload.audio||'';audio.hidden=!wordLookupAudio;document.getElementById('lookup-title').textContent=word+(payload.phonetic?' /'+String(payload.phonetic).replace(/\//g,'')+'/':'');status.classList.remove('loading');status.textContent=payload.suggestions.length+' '+(payload.suggestions.length===1?'meaning':'meanings')+' found · Online dictionary';
    results.innerHTML=payload.suggestions.map(function(item){var saved=(item.pos&&item.pos!=='Translation'?item.pos+': ':'')+item.chinese,details=[];if(item.english)details.push(item.english);if(item.example)details.push('Example: '+item.example+(item.exampleChinese?' / '+item.exampleChinese:''));if(item.collocations&&item.collocations.length)details.push('Collocations: '+item.collocations.join(', '));return '<button type="button" class="lookup-option" data-lookup-meaning="'+esc(saved)+'" data-lookup-example="'+esc(item.example||'')+'"><span class="lookup-pos">'+esc(item.pos||'Translation')+'</span><strong>'+esc(item.chinese)+'</strong>'+(details.length?'<small>'+esc(details.join(' · '))+'</small>':'')+'</button>'}).join('');document.getElementById('lookup-help').hidden=!payload.suggestions.length;
    if(!document.getElementById('meaning-input').value.trim()&&payload.suggestions.length){var first=payload.suggestions[0],value=(first.pos&&first.pos!=='Translation'?first.pos+': ':'')+first.chinese;document.getElementById('meaning-input').value=value;autoMeaningValue=value}
    if(!document.getElementById('example-input').value.trim()&&payload.suggestions.length){var exampleSuggestion=payload.suggestions.find(function(item){return item.example});if(exampleSuggestion){document.getElementById('example-input').value=exampleSuggestion.example;autoExampleValue=exampleSuggestion.example}}
  }
  async function lookupWord(){
    var word=document.getElementById('word-input').value.trim(),button=document.getElementById('lookup-word'),panel=document.getElementById('lookup-panel'),status=document.getElementById('lookup-status');if(!word){toast('Enter an English word first');return}var key=word.toLowerCase(),token=++wordLookupToken;panel.hidden=false;setGoogleTranslateLink(word);document.getElementById('lookup-title').textContent=word;document.getElementById('lookup-results').innerHTML='';document.getElementById('lookup-help').hidden=true;document.getElementById('lookup-audio').hidden=true;status.classList.add('loading');status.textContent='Searching the online dictionary and translation service...';button.disabled=true;button.textContent='Looking Up...';
    try{
      if(wordLookupCache[key]){renderLookupPayload(word,wordLookupCache[key]);return}
      var responses=await Promise.all([fetchJson('https://api.dictionaryapi.dev/api/v2/entries/en/'+encodeURIComponent(word)).catch(function(){return null}),translationRequest(word).catch(function(){return null})]);if(token!==wordLookupToken)return;
      var entries=Array.isArray(responses[0])?responses[0]:[],translationData=responses[1],firstEntry=entries[0]||{},dictionaryPhonetic=firstEntry.phonetic||(firstEntry.phonetics||[]).map(function(item){return item.text}).find(Boolean)||'',audioUrl=(firstEntry.phonetics||[]).map(function(item){return item.audio}).find(Boolean)||'';if(audioUrl.indexOf('//')===0)audioUrl='https:'+audioUrl;
      var definitions=[],seenDefinitions={};entries.forEach(function(entry){(entry.meanings||[]).forEach(function(meaning){(meaning.definitions||[]).slice(0,2).forEach(function(definition){var text=String(definition.definition||'').trim(),id=text.toLowerCase();if(text&&!seenDefinitions[id]&&definitions.length<8){seenDefinitions[id]=true;definitions.push({pos:meaning.partOfSpeech||'Meaning',definition:text,example:String(definition.example||'').trim()})}})})});
      var definitionTranslations=await Promise.all(definitions.map(function(item){return translationRequest(item.definition).then(translatedText).catch(function(){return''})}));if(token!==wordLookupToken)return;
      var suggestions=[],seenSuggestions={};function addSuggestion(pos,chinese,english,example){chinese=decodeText(chinese);if(!/[\u3400-\u9fff]/.test(chinese))return;var id=(pos+'|'+chinese).toLowerCase();if(seenSuggestions[id])return;seenSuggestions[id]=true;suggestions.push({pos:pos,chinese:chinese,english:english||'',example:example||''})}
      addSuggestion('Translation',translatedText(translationData),'Primary translation');(translationData&&translationData.matches||[]).slice(0,5).forEach(function(match){addSuggestion('Translation',match.translation,'Alternative translation')});definitions.forEach(function(item,index){addSuggestion(item.pos,definitionTranslations[index],item.definition,item.example)});
      if(!suggestions.length)throw new Error('No translated meanings');var payload={phonetic:dictionaryPhonetic,audio:audioUrl,suggestions:suggestions};wordLookupCache[key]=payload;renderLookupPayload(word,payload)
    }catch(error){if(token!==wordLookupToken)return;status.classList.remove('loading');status.textContent='Online lookup is unavailable or no entry was found. You can still enter a meaning manually or use Google Translate.'}
    finally{if(token===wordLookupToken){button.disabled=false;button.textContent='Find Meaning & Example'}}
  }
  function subjectLetter(subject){return{Reading:'R',Listening:'L',Writing:'W',Speaking:'S'}[subject]||'T'}
  function render(){
    var done=data.tasks.filter(function(t){return t.done}).length;
    document.getElementById('done-count').innerHTML=done+' <small>/ '+data.tasks.length+'</small>';
    document.getElementById('pending-count').innerHTML=(data.tasks.length-done)+' <small>tasks</small>';
    document.getElementById('focus-minutes').innerHTML=data.focusMinutes+' <small>min</small>';
    document.getElementById('task-hint').textContent=(data.tasks.length-done)+' remaining';
    var list=document.getElementById('task-list');
    list.innerHTML=data.tasks.length?data.tasks.map(function(t){return '<div class="task '+(t.done?'done':'')+'"><div class="subject '+esc(t.subject)+'">'+subjectLetter(t.subject)+'</div><div><h3>'+esc(t.title)+'</h3><p>'+esc(t.subject)+' · '+t.minutes+' minutes</p></div><div class="actions">'+(!t.done?'<button class="start" data-start="'+t.id+'">Start</button><button class="complete" data-done="'+t.id+'">Complete</button>':'<button class="complete" data-done="'+t.id+'">Mark Incomplete</button>')+'<button class="delete" data-delete="'+t.id+'">Delete</button></div></div>'}).join(''):'<div class="empty"><strong>No tasks yet</strong>Use the Add Task button to create one.</div>';
    renderHistory();renderAnalysis();renderPrivacy();renderPublicProfiles();renderVocabulary();renderReview();renderTimer();
  }
  function renderHistory(){
    var rows=data.tasks.filter(function(t){return t.done}).sort(function(a,b){return String(b.completedAt).localeCompare(String(a.completedAt))});
    document.getElementById('history-list').innerHTML=rows.length?rows.map(function(t){var d=t.completedAt?new Date(t.completedAt):new Date();return '<div class="history-row"><time>'+d.toLocaleDateString('en-US')+'</time><strong>'+esc(t.title)+' · '+esc(t.subject)+'</strong><span>Completed</span></div>'}).join(''):'<div class="empty"><strong>No completed tasks yet</strong>Finished tasks will appear here automatically.</div>';
  }
  function todayInputValue(){var now=new Date();return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10)}
  function addScoreInput(key,value){
    var list=document.querySelector('[data-score-list="'+key+'"]'),row=document.createElement('div');if(!list)return;row.className='score-entry';row.innerHTML='<input type="number" min="0" max="6" step="0.1" inputmode="decimal" aria-label="'+esc(performanceLabels[key])+' AI score" placeholder="AI score, 0–6" value="'+(value==null?'':esc(value))+'"><button type="button" data-remove-score aria-label="Remove score">×</button>';list.appendChild(row)
  }
  function resetPerformanceForm(){
    var form=document.getElementById('performance-form');form.querySelectorAll('[data-ratio] input').forEach(function(input){input.value=''});form.querySelectorAll('[data-score-list]').forEach(function(list){list.innerHTML='';addScoreInput(list.dataset.scoreList,'')});document.getElementById('performance-date').value=todayInputValue()
  }
  function ratioTotals(keys,records){var result={correct:0,total:0};(records||data.performance).forEach(function(record){keys.forEach(function(key){var item=record.ratios&&record.ratios[key];if(item&&Number(item.total)>0){result.correct+=Number(item.correct)||0;result.total+=Number(item.total)||0}})});return result}
  function scoreValues(keys,records){var values=[];(records||data.performance).forEach(function(record){keys.forEach(function(key){var scores=record.scores&&record.scores[key];if(Array.isArray(scores))scores.forEach(function(score){score=Number(score);if(Number.isFinite(score))values.push(score)})})});return values}
  function accuracyRate(totals){return totals.total?Math.round(totals.correct/totals.total*100):null}
  function errorRate(totals){var rate=accuracyRate(totals);return rate==null?null:100-rate}
  function averageScore(values){return values.length?values.reduce(function(sum,value){return sum+value},0)/values.length:null}
  function formatScore(value){return value==null?'—':value.toFixed(2).replace(/0$/,'')}
  function breakdownRow(key,type){
    if(type==='ratio'){var totals=ratioTotals([key]),accuracy=accuracyRate(totals),wrong=errorRate(totals);return '<div class="breakdown-row"><div><strong>'+esc(performanceLabels[key])+'</strong><small>'+(totals.total?totals.correct+' / '+totals.total+' correct':'No question data')+'</small></div><div class="breakdown-numbers"><b>'+(accuracy==null?'—':accuracy+'% accuracy')+'</b>'+(wrong==null?'':'<span>'+wrong+'% wrong</span><div class="track"><i style="width:'+accuracy+'%"></i></div>')+'</div></div>'}
    var values=scoreValues([key]),average=averageScore(values);return '<div class="breakdown-row"><div><strong>'+esc(performanceLabels[key])+'</strong><small>'+(values.length?values.length+' AI '+(values.length===1?'score':'scores'):'No AI scores')+'</small></div><div class="breakdown-numbers"><b>'+(average==null?'—':'Average '+formatScore(average)+' / 6')+'</b></div></div>'
  }
  function performanceSessionSummary(record){
    var records=[record],parts=[];performanceSections.forEach(function(section){var totals=ratioTotals(section.ratios,records),values=scoreValues(section.scores,records),details=[];if(totals.total)details.push(totals.correct+' / '+totals.total+' ('+accuracyRate(totals)+'%)');if(values.length)details.push('AI avg '+formatScore(averageScore(values))+' / 6');if(details.length)parts.push(section.name+': '+details.join(' · '))});return parts
  }
  function renderAnalysis(){
    var reading=ratioTotals(performanceSections[0].ratios),listening=ratioTotals(performanceSections[1].ratios),speakingScores=scoreValues(performanceSections[2].scores),writingQuestions=ratioTotals(performanceSections[3].ratios),writingScores=scoreValues(performanceSections[3].scores),readingAccuracy=accuracyRate(reading),listeningAccuracy=accuracyRate(listening),speakingAverage=averageScore(speakingScores),writingAverage=averageScore(writingScores),writingAccuracy=accuracyRate(writingQuestions);
    document.getElementById('performance-reading-stat').textContent=readingAccuracy==null?'—':readingAccuracy+'%';document.getElementById('performance-reading-note').textContent=reading.total?errorRate(reading)+'% wrong · '+reading.correct+' / '+reading.total+' correct':'No question data yet';
    document.getElementById('performance-listening-stat').textContent=listeningAccuracy==null?'—':listeningAccuracy+'%';document.getElementById('performance-listening-note').textContent=listening.total?errorRate(listening)+'% wrong · '+listening.correct+' / '+listening.total+' correct':'No question data yet';
    document.getElementById('performance-speaking-stat').textContent=speakingAverage==null?'—':formatScore(speakingAverage)+' / 6';document.getElementById('performance-speaking-note').textContent=speakingScores.length?speakingScores.length+' saved AI '+(speakingScores.length===1?'score':'scores'):'No AI scores yet';
    document.getElementById('performance-writing-stat').textContent=writingAverage!=null?formatScore(writingAverage)+' / 6':writingAccuracy==null?'—':writingAccuracy+'%';document.getElementById('performance-writing-note').textContent=(writingQuestions.total?'Build a Sentence: '+writingAccuracy+'% accuracy · '+errorRate(writingQuestions)+'% wrong':'No sentence question data')+(writingScores.length?' · '+writingScores.length+' AI '+(writingScores.length===1?'score':'scores'):'');
    document.getElementById('performance-breakdown').innerHTML=performanceSections.map(function(section){return '<section class="breakdown-section"><h3>'+section.name+'</h3>'+section.ratios.map(function(key){return breakdownRow(key,'ratio')}).join('')+section.scores.map(function(key){return breakdownRow(key,'score')}).join('')+'</section>'}).join('');
    var recent=data.performance.slice(0,12),log=document.getElementById('performance-log');log.innerHTML=recent.length?recent.map(function(record){var date=new Date(record.date+'T00:00:00'),summary=performanceSessionSummary(record);return '<div class="performance-log-row"><time>'+date.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'})+'</time><strong>'+summary.map(esc).join('<br>')+'</strong><button type="button" data-delete-performance="'+esc(record.id)+'" aria-label="Delete practice record">×</button></div>'}).join('')+(data.performance.length>recent.length?'<div class="performance-empty">Showing the latest '+recent.length+' of '+data.performance.length+' sessions.</div>':''):'<div class="performance-empty">No practice results yet.<br>Use the form above to save your first session.</div>'
  }
  function progressSharePayload(snapshot){
    snapshot=snapshot||data;var records=Array.isArray(snapshot.performance)?snapshot.performance:[],reading=ratioTotals(performanceSections[0].ratios,records),listening=ratioTotals(performanceSections[1].ratios,records),speaking=scoreValues(performanceSections[2].scores,records),writingQuestions=ratioTotals(performanceSections[3].ratios,records),writingScores=scoreValues(performanceSections[3].scores,records),privateWords=Array.isArray(snapshot.vocabulary)?snapshot.vocabulary:[],tasks=Array.isArray(snapshot.tasks)?snapshot.tasks:[];
    function rounded(value){return value==null?null:Number(value.toFixed(2))}
    return{readingAccuracy:accuracyRate(reading),listeningAccuracy:accuracyRate(listening),speakingAverage:rounded(averageScore(speaking)),writingAccuracy:accuracyRate(writingQuestions),writingAverage:rounded(averageScore(writingScores)),focusMinutes:Math.max(0,Number(snapshot.focusMinutes)||0),tasksCompleted:tasks.filter(function(task){return task.done}).length,vocabularyCount:privateWords.length,masteredCount:privateWords.filter(function(card){return card.mastered}).length}
  }
  function renderPrivacy(){
    var toggle=document.getElementById('progress-public-toggle'),note=document.getElementById('progress-sharing-note');toggle.checked=Boolean(data.progressPublic);toggle.disabled=!cloudUser;
    if(!cloudUser)note.textContent='Sign in to choose whether other learners can view your progress summary.';
    else if(data.progressPublic)note.textContent='Your summary and Google display name are visible. Only you can change or hide them.';
    else note.textContent='Your tasks, scores, study time, and vocabulary statistics are private.';
  }
  function communityValue(value,suffix){return value==null?'Not shared':String(value)+(suffix||'')}
  function renderPublicProfiles(){
    var status=document.getElementById('public-profile-status'),list=document.getElementById('public-profile-list');
    status.textContent=publicProfileState==='loading'?'Loading shared profiles...':publicProfileState==='error'?'Shared profiles unavailable':publicProfiles.length+' '+(publicProfiles.length===1?'learner is':'learners are')+' sharing';
    if(publicProfileState==='loading'){list.innerHTML='<div class="community-empty">Loading community progress...</div>';return}
    if(publicProfileState==='error'){list.innerHTML='<div class="community-empty">Publish the updated Firestore rules to enable read-only community progress.</div>';return}
    list.innerHTML=publicProfiles.length?publicProfiles.map(function(profile){var updated=profile.updatedAt?new Date(profile.updatedAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Recently';return '<article class="community-profile"><h3>'+esc(profile.displayName||'TOEFL Learner')+'</h3><time>Updated '+esc(updated)+'</time><div class="community-metrics"><div class="community-metric"><span>Reading</span><strong>'+communityValue(profile.readingAccuracy,'%')+'</strong></div><div class="community-metric"><span>Listening</span><strong>'+communityValue(profile.listeningAccuracy,'%')+'</strong></div><div class="community-metric"><span>Speaking</span><strong>'+communityValue(profile.speakingAverage,' / 6')+'</strong></div><div class="community-metric"><span>Writing</span><strong>'+communityValue(profile.writingAverage!=null?profile.writingAverage:profile.writingAccuracy,profile.writingAverage!=null?' / 6':'%')+'</strong></div><div class="community-metric"><span>Focus</span><strong>'+communityValue(profile.focusMinutes,' min')+'</strong></div><div class="community-metric"><span>Vocabulary</span><strong>'+communityValue(profile.vocabularyCount,' words')+'</strong></div></div></article>'}).join(''):'<div class="community-empty">No learner has shared progress yet.</div>';
  }
  function collectPerformanceRecord(){
    var form=document.getElementById('performance-form'),ratios={},scores={},hasData=false,invalidInput=null,invalidMessage='';
    form.querySelectorAll('[data-ratio]').forEach(function(group){if(invalidInput)return;var correctInput=group.querySelector('[data-value="correct"]'),totalInput=group.querySelector('[data-value="total"]'),hasCorrect=correctInput.value!=='',hasTotal=totalInput.value!=='';if(hasCorrect!==hasTotal){invalidInput=hasCorrect?totalInput:correctInput;invalidMessage='Enter both the correct and total question counts.';return}if(hasCorrect){var correct=Number(correctInput.value),total=Number(totalInput.value);if(!Number.isInteger(correct)||!Number.isInteger(total)||total<1||correct<0||correct>total){invalidInput=correct>total?correctInput:totalInput;invalidMessage='Correct answers must be a whole number between 0 and the total.';return}ratios[group.dataset.ratio]={correct:correct,total:total};hasData=true}});
    if(invalidInput){toast(invalidMessage);invalidInput.focus();return null}
    form.querySelectorAll('[data-score-group]').forEach(function(group){var values=Array.from(group.querySelectorAll('input')).map(function(input){return input.value===''?null:Number(input.value)}).filter(function(value){return value!=null&&Number.isFinite(value)});if(values.length){scores[group.dataset.scoreGroup]=values;hasData=true}});
    if(!hasData){toast('Enter at least one practice result before saving.');return null}
    return{id:'p'+Date.now(),date:document.getElementById('performance-date').value||todayInputValue(),ratios:ratios,scores:scores}
  }
  function renderLegacyVocabulary(){
    var count=data.vocabulary.length,query=vocabularyQuery.toLowerCase(),cards=data.vocabulary.filter(function(card){return !query||String(card.word).toLowerCase().indexOf(query)>-1||String(card.meaning).toLowerCase().indexOf(query)>-1||String(card.example||'').toLowerCase().indexOf(query)>-1});
    cards.sort(function(a,b){var comparison=String(a.word).localeCompare(String(b.word),undefined,{sensitivity:'base'});if(vocabularySort==='az')return comparison;if(vocabularySort==='za')return-comparison;return String(b.id).localeCompare(String(a.id),undefined,{numeric:true})});
    var pageCount=Math.max(1,Math.ceil(cards.length/vocabularyPageSize));vocabularyPage=Math.min(Math.max(1,vocabularyPage),pageCount);
    var start=(vocabularyPage-1)*vocabularyPageSize,visible=cards.slice(start,start+vocabularyPageSize),pagination=document.getElementById('word-pagination');
    document.getElementById('word-count').textContent=count+' '+(count===1?'word':'words');
    document.getElementById('flashcard-grid').innerHTML=visible.length?visible.map(function(card){var example=String(card.example||'').trim()||'No example sentence saved yet.';return '<article class="flashcard" data-card="'+card.id+'" data-stage="0" data-word-label="'+esc(card.word)+'" data-mastered="'+Boolean(card.mastered)+'" tabindex="0" role="button" aria-label="Show the example sentence for '+esc(card.word)+'">'+(card.mastered?'<span class="mastered-badge">Mastered</span>':'')+'<button type="button" class="card-delete" data-word-delete="'+card.id+'" aria-label="Delete '+esc(card.word)+'">×</button><div class="word">'+esc(card.word)+'</div><div class="example"><span>Example sentence</span>'+esc(example)+'</div><div class="meaning">'+esc(card.meaning)+'</div><div class="hint">'+(card.mastered?'Mastered · Click for example':'Click for example')+'</div></article>'}).join(''):count?'<div class="word-empty"><strong>No matching cards</strong>Try a different word, meaning, or example.</div>':'<div class="word-empty"><strong>No vocabulary cards yet</strong>Add a word, example sentence, and Chinese meaning to start your personal collection.</div>';
    pagination.hidden=!cards.length;
    if(cards.length){document.getElementById('word-range').textContent='Showing '+(start+1)+'-'+Math.min(start+vocabularyPageSize,cards.length)+' of '+cards.length+(cards.length!==count?' matching cards':'');document.getElementById('word-page').textContent='Page '+vocabularyPage+' of '+pageCount;document.getElementById('word-prev').disabled=vocabularyPage===1;document.getElementById('word-next').disabled=vocabularyPage===pageCount}
  }
  function privateCardForPublic(publicId){return data.vocabulary.find(function(card){return card.publicId===publicId||card.publicSourceId===publicId})}
  function flashcardHtml(card,source){
    var example=String(card.example||'').trim()||'No example sentence saved yet.',isPrivate=source==='private',linked=isPrivate&&Boolean(card.publicId),owner=source==='public'?(card.ownerName||'TOEFL Learner'):'',actions='';
    if(isPrivate)actions=linked?'<button type="button" disabled>Shared publicly</button>':'<button type="button" data-publish-private="'+esc(card.id)+'">Share Publicly</button>';
    else{
      var saved=Boolean(privateCardForPublic(card.id));actions='<button type="button" data-import-public="'+esc(card.id)+'"'+(saved?' disabled':'')+'>'+(saved?'Saved Privately':'Add to My Words')+'</button>';
      if(cloudUser&&card.ownerId===cloudUser.uid)actions+='<button type="button" class="danger" data-delete-public="'+esc(card.id)+'">Remove Public Card</button>';
    }
    return '<article class="flashcard" data-card="'+esc(source+':'+card.id)+'" data-stage="0" data-word-label="'+esc(card.word)+'" data-mastered="'+Boolean(card.mastered)+'" tabindex="0" role="button" aria-label="Show the example sentence for '+esc(card.word)+'"><span class="flashcard-source">'+(isPrivate?(linked?'Shared':'Private'):'Public')+'</span>'+(isPrivate?'<button type="button" class="card-delete" data-word-delete="'+esc(card.id)+'" aria-label="Delete '+esc(card.word)+'">×</button>':'')+'<div class="word">'+esc(card.word)+'</div><div class="example"><span>Example sentence</span>'+esc(example)+'</div><div class="meaning">'+esc(card.meaning)+'</div>'+(owner?'<div class="flashcard-owner">Shared by '+esc(owner)+'</div>':'')+'<div class="hint">Click for example</div><div class="card-actions">'+actions+'</div></article>'
  }
  function renderVocabulary(){
    var sourceCards=vocabularyScope==='public'?publicVocabulary:data.vocabulary,count=sourceCards.length,query=vocabularyQuery.toLowerCase(),cards=sourceCards.filter(function(card){return !query||String(card.word).toLowerCase().indexOf(query)>-1||String(card.meaning).toLowerCase().indexOf(query)>-1||String(card.example||'').toLowerCase().indexOf(query)>-1});
    cards.sort(function(a,b){var comparison=String(a.word).localeCompare(String(b.word),undefined,{sensitivity:'base'});if(vocabularySort==='az')return comparison;if(vocabularySort==='za')return-comparison;return Number(b.createdAt||String(b.id).replace(/\D/g,'')||0)-Number(a.createdAt||String(a.id).replace(/\D/g,'')||0)});
    var pageCount=Math.max(1,Math.ceil(cards.length/vocabularyPageSize));vocabularyPage=Math.min(Math.max(1,vocabularyPage),pageCount);var start=(vocabularyPage-1)*vocabularyPageSize,visible=cards.slice(start,start+vocabularyPageSize),pagination=document.getElementById('word-pagination'),isPublic=vocabularyScope==='public';
    document.querySelectorAll('[data-library-scope]').forEach(function(button){button.classList.toggle('active',button.dataset.libraryScope===vocabularyScope)});
    document.getElementById('library-title').textContent=isPublic?'Community Flashcards':'Your Private Flashcards';
    document.getElementById('library-note').textContent=isPublic?'Everyone can study these cards. Only each card owner can remove it.':'Only you can access these cards. Share only the cards you choose.';
    document.getElementById('word-count').textContent=count+' '+(count===1?'word':'words');
    var emptyMessage=isPublic?(publicVocabularyState==='loading'?'<strong>Loading the Public Library...</strong>':publicVocabularyState==='error'?'<strong>Public Library unavailable</strong>Publish the updated Firestore rules, then reload this page.':'<strong>No public vocabulary yet</strong>Be the first learner to publish a card.'):'<strong>No vocabulary cards yet</strong>Add a word, example sentence, and Chinese meaning to start your private collection.';
    document.getElementById('flashcard-grid').innerHTML=visible.length?visible.map(function(card){return flashcardHtml(card,isPublic?'public':'private')}).join(''):count?'<div class="word-empty"><strong>No matching cards</strong>Try a different word, meaning, or example.</div>':'<div class="word-empty">'+emptyMessage+'</div>';
    pagination.hidden=!cards.length;if(cards.length){document.getElementById('word-range').textContent='Showing '+(start+1)+'-'+Math.min(start+vocabularyPageSize,cards.length)+' of '+cards.length+(cards.length!==count?' matching cards':'');document.getElementById('word-page').textContent='Page '+vocabularyPage+' of '+pageCount;document.getElementById('word-prev').disabled=vocabularyPage===1;document.getElementById('word-next').disabled=vocabularyPage===pageCount}
  }
  function advanceFlashcard(card){
    var stage=(Number(card.dataset.stage||0)+1)%3,word=card.dataset.wordLabel||'this word',hint=card.querySelector('.hint');card.dataset.stage=String(stage);card.classList.toggle('example-shown',stage>=1);card.classList.toggle('revealed',stage===2);
    if(stage===0){hint.textContent=(card.dataset.mastered==='true'?'Mastered · ':'')+'Click for example';card.setAttribute('aria-label','Show the example sentence for '+word)}
    else if(stage===1){hint.textContent='Click for Chinese meaning';card.setAttribute('aria-label','Show the Chinese meaning of '+word)}
    else{hint.textContent='Click to return to the word';card.setAttribute('aria-label','Hide the details for '+word)}
  }
  function dueVocabulary(){var now=Date.now();return data.vocabulary.filter(function(card){return !card.mastered&&Number(card.reviewDue||0)<=now}).sort(function(a,b){return Number(a.reviewDue||0)-Number(b.reviewDue||0)})}
  function reviewStageText(card){return['First review','1-day review','2-day review','4-day review','7-day review','15-day review','30-day review'][Math.min(Number(card.reviewStage||0),6)]}
  function nextReviewText(){var now=Date.now(),future=data.vocabulary.filter(function(card){return!card.mastered}).map(function(card){return Number(card.reviewDue||0)}).filter(function(time){return time>now}).sort(function(a,b){return a-b});return future.length?new Date(future[0]).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''}
  function updateReviewStats(){
    var due=dueVocabulary().length,mastered=data.vocabulary.filter(function(card){return card.mastered}).length,total=data.vocabulary.reduce(function(sum,card){return sum+Number(card.reviewCount||0)},0);
    document.getElementById('review-due-count').textContent=due;document.getElementById('review-mastered-count').textContent=mastered;document.getElementById('review-total-count').textContent=total;document.getElementById('review-nav-count').textContent=due;
  }
  function renderMasteredLibrary(){
    var query=masteredQuery.toLowerCase(),cards=data.vocabulary.filter(function(card){return card.mastered&&(!query||String(card.word).toLowerCase().indexOf(query)>-1||String(card.meaning).toLowerCase().indexOf(query)>-1||String(card.example||'').toLowerCase().indexOf(query)>-1)}).sort(function(a,b){return Number(b.masteredAt||0)-Number(a.masteredAt||0)||String(a.word).localeCompare(String(b.word))}),pageCount=Math.max(1,Math.ceil(cards.length/masteredPageSize));masteredPage=Math.min(Math.max(1,masteredPage),pageCount);var start=(masteredPage-1)*masteredPageSize,visible=cards.slice(start,start+masteredPageSize),pagination=document.getElementById('mastered-pagination');
    document.getElementById('mastered-list').innerHTML=visible.length?visible.map(function(card){var date=card.masteredAt?new Date(card.masteredAt).toLocaleDateString('en-US'):'Mastered';return '<div class="mastered-row"><strong>'+esc(card.word)+'</strong><span>'+esc(card.meaning)+'</span><time>'+date+'</time><button type="button" data-restore-word="'+card.id+'">Return to Review</button></div>'}).join(''):'<div class="mastered-empty">'+(data.vocabulary.some(function(card){return card.mastered})?'No mastered words match your search.':'Words marked Already Mastered during a quiz will appear here.')+'</div>';
    pagination.hidden=!cards.length;if(cards.length){document.getElementById('mastered-range').textContent='Showing '+(start+1)+'-'+Math.min(start+masteredPageSize,cards.length)+' of '+cards.length;document.getElementById('mastered-page').textContent='Page '+masteredPage+' of '+pageCount;document.getElementById('mastered-prev').disabled=masteredPage===1;document.getElementById('mastered-next').disabled=masteredPage===pageCount}
  }
  function renderReview(){
    updateReviewStats();renderMasteredLibrary();
    if(reviewActive){showQuizCard();return}
    var ready=document.getElementById('quiz-ready'),session=document.getElementById('quiz-session'),button=document.getElementById('start-review'),due=dueVocabulary().length;
    ready.hidden=false;session.hidden=true;button.disabled=false;
    if(!data.vocabulary.length){document.getElementById('quiz-ready-title').textContent='No vocabulary cards yet';document.getElementById('quiz-ready-note').textContent='Add words to your Vocabulary Database before starting a memory quiz.';button.textContent='Add Words';button.dataset.action='add'}
    else if(!due){var next=nextReviewText();document.getElementById('quiz-ready-title').textContent='All caught up';document.getElementById('quiz-ready-note').textContent=next?'Your next scheduled review is '+next+'.':'There are no reviews due right now.';button.textContent='No Reviews Due';button.disabled=true;button.dataset.action='wait'}
    else{document.getElementById('quiz-ready-title').textContent=due+' '+(due===1?'card is':'cards are')+' ready';document.getElementById('quiz-ready-note').textContent='Review up to '+reviewSessionSize+' due cards in this session.';button.textContent='Start Review';button.dataset.action='review'}
  }
  function currentReviewCard(){var id=reviewQueue[reviewPosition];return data.vocabulary.find(function(card){return card.id===id})}
  function finishReviewSession(){reviewActive=false;reviewQueue=[];reviewPosition=0;renderReview();toast('Review session complete')}
  function showQuizCard(){
    var card=currentReviewCard();while(!card&&reviewPosition<reviewQueue.length){reviewPosition++;card=currentReviewCard()}if(!card){finishReviewSession();return}
    document.getElementById('quiz-ready').hidden=true;document.getElementById('quiz-session').hidden=false;document.getElementById('quiz-progress').textContent='Card '+(reviewPosition+1)+' of '+reviewQueue.length;document.getElementById('quiz-stage').textContent=reviewStageText(card);document.getElementById('quiz-word').textContent=card.word;document.getElementById('quiz-reveal').hidden=false;document.getElementById('quiz-result').hidden=true;document.getElementById('quiz-reveal').focus();
  }
  function startReview(){reviewQueue=dueVocabulary().slice(0,reviewSessionSize).map(function(card){return card.id});if(!reviewQueue.length){renderReview();return}reviewPosition=0;reviewActive=true;showQuizCard()}
  function gradeReview(remembered){
    var card=currentReviewCard();if(!card)return;var now=Date.now(),stage=Math.max(0,Number(card.reviewStage||0));card.reviewCount=Number(card.reviewCount||0)+1;card.reviewLast=now;
    card.mastered=false;card.masteredAt=null;if(remembered){var days=reviewIntervals[Math.min(stage,reviewIntervals.length-1)];card.reviewStage=Math.min(stage+1,reviewIntervals.length);card.reviewDue=now+days*86400000}else{card.reviewStage=0;card.reviewDue=now+600000}
    save();reviewPosition++;updateReviewStats();if(reviewPosition>=reviewQueue.length)finishReviewSession();else showQuizCard();
  }
  function masterReviewCard(){var card=currentReviewCard();if(!card)return;var now=Date.now();card.reviewCount=Number(card.reviewCount||0)+1;card.reviewLast=now;card.mastered=true;card.masteredAt=now;card.reviewDue=0;save();reviewPosition++;renderVocabulary();updateReviewStats();renderMasteredLibrary();if(reviewPosition>=reviewQueue.length)finishReviewSession();else showQuizCard()}
  function makeReviewCard(source,card){
    var state=source==='private'?card:(data.publicReview[card.id]||{});
    return{id:card.id,reviewKey:source+':'+card.id,reviewSource:source,word:card.word,meaning:card.meaning,example:card.example||'',reviewStage:Number(state.reviewStage||0),reviewDue:Number(state.reviewDue||0),reviewCount:Number(state.reviewCount||0),reviewLast:Number(state.reviewLast||0),mastered:Boolean(state.mastered),masteredAt:state.masteredAt||null}
  }
  function selectedReviewCards(){
    var cards=[],source=data.quizSource||'private',privatePublicIds={};
    data.vocabulary.forEach(function(card){if(card.publicId)privatePublicIds[card.publicId]=true;if(card.publicSourceId)privatePublicIds[card.publicSourceId]=true;if(source!=='public')cards.push(makeReviewCard('private',card))});
    if(source!=='private')publicVocabulary.forEach(function(card){if(source==='both'&&privatePublicIds[card.id])return;cards.push(makeReviewCard('public',card))});
    return cards
  }
  function allPersonalReviewCards(){
    var cards=data.vocabulary.map(function(card){return makeReviewCard('private',card)});
    publicVocabulary.forEach(function(card){if(Object.prototype.hasOwnProperty.call(data.publicReview,card.id))cards.push(makeReviewCard('public',card))});
    return cards
  }
  function findReviewCard(key){
    var parts=String(key||'').split(':'),source=parts.shift(),id=parts.join(':');
    if(source==='private'){var privateCard=data.vocabulary.find(function(card){return card.id===id});return privateCard?makeReviewCard('private',privateCard):null}
    var publicCard=publicVocabulary.find(function(card){return card.id===id});return publicCard?makeReviewCard('public',publicCard):null
  }
  function storeReviewCard(card,changes){
    if(card.reviewSource==='private'){var target=data.vocabulary.find(function(item){return item.id===card.id});if(target)Object.assign(target,changes)}
    else{var existing=data.publicReview[card.id]||{};data.publicReview[card.id]=Object.assign({},existing,changes)}
  }
  function dueVocabulary(){var now=Date.now();return selectedReviewCards().filter(function(card){return !card.mastered&&Number(card.reviewDue||0)<=now}).sort(function(a,b){return Number(a.reviewDue||0)-Number(b.reviewDue||0)})}
  function reviewStageText(card){return['First review','1-day review','2-day review','4-day review','7-day review','15-day review','30-day review'][Math.min(Number(card.reviewStage||0),6)]}
  function nextReviewText(){var now=Date.now(),future=selectedReviewCards().filter(function(card){return!card.mastered}).map(function(card){return Number(card.reviewDue||0)}).filter(function(time){return time>now}).sort(function(a,b){return a-b});return future.length?new Date(future[0]).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):''}
  function updateReviewStats(){
    var cards=selectedReviewCards(),now=Date.now(),due=cards.filter(function(card){return!card.mastered&&Number(card.reviewDue||0)<=now}).length,mastered=cards.filter(function(card){return card.mastered}).length,total=cards.reduce(function(sum,card){return sum+Number(card.reviewCount||0)},0);
    document.getElementById('review-due-count').textContent=due;document.getElementById('review-mastered-count').textContent=mastered;document.getElementById('review-total-count').textContent=total;document.getElementById('review-nav-count').textContent=due
  }
  function renderMasteredLibrary(){
    var query=masteredQuery.toLowerCase(),cards=allPersonalReviewCards().filter(function(card){return card.mastered&&(!query||String(card.word).toLowerCase().indexOf(query)>-1||String(card.meaning).toLowerCase().indexOf(query)>-1||String(card.example||'').toLowerCase().indexOf(query)>-1)}).sort(function(a,b){return Number(b.masteredAt||0)-Number(a.masteredAt||0)||String(a.word).localeCompare(String(b.word))}),pageCount=Math.max(1,Math.ceil(cards.length/masteredPageSize));masteredPage=Math.min(Math.max(1,masteredPage),pageCount);var start=(masteredPage-1)*masteredPageSize,visible=cards.slice(start,start+masteredPageSize),pagination=document.getElementById('mastered-pagination');
    document.getElementById('mastered-list').innerHTML=visible.length?visible.map(function(card){var date=card.masteredAt?new Date(card.masteredAt).toLocaleDateString('en-US'):'Mastered';return '<div class="mastered-row"><strong>'+esc(card.word)+'</strong><span>'+esc(card.meaning)+'<small> '+(card.reviewSource==='public'?'Public word':'Private word')+'</small></span><time>'+date+'</time><button type="button" data-restore-word="'+esc(card.reviewKey)+'">Return to Review</button></div>'}).join(''):'<div class="mastered-empty">'+(allPersonalReviewCards().some(function(card){return card.mastered})?'No mastered words match your search.':'Words marked Already Mastered during a quiz will appear here.')+'</div>';
    pagination.hidden=!cards.length;if(cards.length){document.getElementById('mastered-range').textContent='Showing '+(start+1)+'-'+Math.min(start+masteredPageSize,cards.length)+' of '+cards.length;document.getElementById('mastered-page').textContent='Page '+masteredPage+' of '+pageCount;document.getElementById('mastered-prev').disabled=masteredPage===1;document.getElementById('mastered-next').disabled=masteredPage===pageCount}
  }
  function renderReview(){
    updateReviewStats();renderMasteredLibrary();document.getElementById('quiz-source').value=data.quizSource||'private';
    if(reviewActive){showQuizCard();return}
    var ready=document.getElementById('quiz-ready'),session=document.getElementById('quiz-session'),button=document.getElementById('start-review'),cards=selectedReviewCards(),due=dueVocabulary().length,usesPublic=data.quizSource!=='private';
    ready.hidden=false;session.hidden=true;button.disabled=false;
    if(usesPublic&&publicVocabularyState==='loading'){document.getElementById('quiz-ready-title').textContent='Loading Public Library';document.getElementById('quiz-ready-note').textContent='Shared vocabulary is being downloaded from Firebase.';button.textContent='Please Wait';button.disabled=true;button.dataset.action='wait'}
    else if(usesPublic&&publicVocabularyState==='error'){document.getElementById('quiz-ready-title').textContent='Public Library unavailable';document.getElementById('quiz-ready-note').textContent='Publish the updated Firestore rules, then reload the website.';button.textContent='Unavailable';button.disabled=true;button.dataset.action='wait'}
    else if(!cards.length){document.getElementById('quiz-ready-title').textContent='No words in this source';document.getElementById('quiz-ready-note').textContent=data.quizSource==='private'?'Add words to your private Vocabulary Database before starting a memory quiz.':'The selected library does not contain any vocabulary cards yet.';button.textContent=data.quizSource==='private'?'Add Words':'No Words Available';button.disabled=data.quizSource!=='private';button.dataset.action=data.quizSource==='private'?'add':'wait'}
    else if(!due){var next=nextReviewText();document.getElementById('quiz-ready-title').textContent='All caught up';document.getElementById('quiz-ready-note').textContent=next?'Your next scheduled review is '+next+'.':'There are no reviews due right now.';button.textContent='No Reviews Due';button.disabled=true;button.dataset.action='wait'}
    else{document.getElementById('quiz-ready-title').textContent=due+' '+(due===1?'card is':'cards are')+' ready';document.getElementById('quiz-ready-note').textContent='Review up to '+reviewSessionSize+' due cards. Your answers remain private.';button.textContent='Start Review';button.dataset.action='review'}
  }
  function currentReviewCard(){return findReviewCard(reviewQueue[reviewPosition])}
  function finishReviewSession(){reviewActive=false;reviewQueue=[];reviewPosition=0;document.getElementById('quiz-source').disabled=false;renderReview();toast('Review session complete')}
  function showQuizCard(){
    var card=currentReviewCard();while(!card&&reviewPosition<reviewQueue.length){reviewPosition++;card=currentReviewCard()}if(!card){finishReviewSession();return}
    document.getElementById('quiz-ready').hidden=true;document.getElementById('quiz-session').hidden=false;document.getElementById('quiz-source').disabled=true;document.getElementById('quiz-progress').textContent='Card '+(reviewPosition+1)+' of '+reviewQueue.length;document.getElementById('quiz-stage').textContent=reviewStageText(card)+' - '+(card.reviewSource==='public'?'Public word':'Private word');document.getElementById('quiz-word').textContent=card.word;document.getElementById('quiz-reveal').hidden=false;document.getElementById('quiz-result').hidden=true;document.getElementById('quiz-reveal').focus()
  }
  function startReview(){reviewQueue=dueVocabulary().slice(0,reviewSessionSize).map(function(card){return card.reviewKey});if(!reviewQueue.length){renderReview();return}reviewPosition=0;reviewActive=true;showQuizCard()}
  function gradeReview(remembered){
    var card=currentReviewCard();if(!card)return;var now=Date.now(),stage=Math.max(0,Number(card.reviewStage||0)),changes={reviewCount:Number(card.reviewCount||0)+1,reviewLast:now,mastered:false,masteredAt:null};
    if(remembered){var days=reviewIntervals[Math.min(stage,reviewIntervals.length-1)];changes.reviewStage=Math.min(stage+1,reviewIntervals.length);changes.reviewDue=now+days*86400000}else{changes.reviewStage=0;changes.reviewDue=now+600000}
    storeReviewCard(card,changes);save();reviewPosition++;updateReviewStats();if(reviewPosition>=reviewQueue.length)finishReviewSession();else showQuizCard()
  }
  function masterReviewCard(){
    var card=currentReviewCard();if(!card)return;var now=Date.now();storeReviewCard(card,{reviewCount:Number(card.reviewCount||0)+1,reviewLast:now,mastered:true,masteredAt:now,reviewDue:0});save();reviewPosition++;renderVocabulary();updateReviewStats();renderMasteredLibrary();if(reviewPosition>=reviewQueue.length)finishReviewSession();else showQuizCard()
  }
  function remaining(){if(!data.timer)return 1500;if(data.timer.running)return Math.max(0,Math.ceil((data.timer.endAt-Date.now())/1000));return data.timer.remaining}
  function renderTimer(){
    var seconds=remaining(),m=Math.floor(seconds/60),s=seconds%60;
    document.getElementById('timer-text').textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
    var task=data.timer&&data.tasks.find(function(t){return t.id===data.timer.taskId});
    document.getElementById('current-task').textContent=task?task.title:'Choose a task from the list';
    document.getElementById('timer-state').textContent=data.timer?(data.timer.running?'Focus in progress':'Paused'):'Ready to begin';
    document.getElementById('timer-toggle').textContent=data.timer&&data.timer.running?'Pause':data.timer?'Resume':'Start';
    if(data.timer&&data.timer.running&&seconds===0){data.timer.running=false;data.focusMinutes+=Math.round((data.timer.total||1500)/60);save();toast('Focus session complete!');}
  }
  function startTask(id){var task=data.tasks.find(function(t){return t.id===id});if(!task)return;var total=task.minutes*60;data.timer={taskId:id,total:total,remaining:total,running:true,endAt:Date.now()+total*1000};save();render();toast('Timer started')}
  function openPage(id){document.querySelectorAll('nav button').forEach(function(button){button.classList.toggle('active',button.dataset.page===id)});document.querySelectorAll('.page').forEach(function(page){page.classList.toggle('active',page.id===id)});if(id==='review')renderReview()}
  document.querySelector('nav').addEventListener('click',function(e){var b=e.target.closest('[data-page]');if(b)openPage(b.dataset.page)});
  document.getElementById('task-list').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;if(b.dataset.start)startTask(b.dataset.start);if(b.dataset.done){var t=data.tasks.find(function(x){return x.id===b.dataset.done});t.done=!t.done;t.completedAt=t.done?new Date().toISOString():null;save();render();toast(t.done?'Task completed':'Task marked incomplete')}if(b.dataset.delete&&confirm('Delete this task?')){data.tasks=data.tasks.filter(function(x){return x.id!==b.dataset.delete});if(data.timer&&data.timer.taskId===b.dataset.delete)data.timer=null;save();render()}});
  document.getElementById('add-button').onclick=function(){document.getElementById('task-dialog').showModal()};document.getElementById('cancel-dialog').onclick=function(){document.getElementById('task-dialog').close()};
  function updatePublishChoice(){var checkbox=document.getElementById('publish-word'),note=document.getElementById('publish-word-note'),available=Boolean(cloudUser&&publicVocabularyWriter);checkbox.disabled=!available;if(!available)checkbox.checked=false;note.textContent=available?'Anyone can study it, but only you can remove it.':'Sign in with Google to publish a shared card.'}
  document.getElementById('add-word-button').onclick=function(){document.getElementById('word-form').reset();resetWordLookup();updatePublishChoice();document.getElementById('word-dialog').showModal();document.getElementById('word-input').focus()};document.getElementById('cancel-word-dialog').onclick=function(){document.getElementById('word-form').reset();resetWordLookup();document.getElementById('word-dialog').close()};
  document.getElementById('task-form').addEventListener('submit',function(e){e.preventDefault();var title=document.getElementById('task-title').value.trim(),minutes=Number(document.getElementById('task-minutes').value);if(!title||minutes<1)return;data.tasks.push({id:'t'+Date.now(),title:title,subject:document.getElementById('task-subject').value,minutes:minutes,done:false});save();this.reset();document.getElementById('task-minutes').value=25;document.getElementById('task-dialog').close();render();toast('Task added')});
  document.getElementById('performance-form').addEventListener('click',function(e){var add=e.target.closest('[data-add-score]'),remove=e.target.closest('[data-remove-score]');if(add){addScoreInput(add.dataset.addScore,'');var list=document.querySelector('[data-score-list="'+add.dataset.addScore+'"]');list.lastElementChild.querySelector('input').focus()}if(remove){var list=remove.closest('.score-list');if(list.children.length===1)remove.previousElementSibling.value='';else remove.parentElement.remove()}});
  document.getElementById('performance-form').addEventListener('submit',function(e){e.preventDefault();var record=collectPerformanceRecord();if(!record)return;data.performance.unshift(record);save();resetPerformanceForm();renderAnalysis();toast('Practice results saved')});
  document.getElementById('performance-log').addEventListener('click',function(e){var button=e.target.closest('[data-delete-performance]');if(!button)return;if(confirm('Delete this practice record?')){data.performance=data.performance.filter(function(record){return record.id!==button.dataset.deletePerformance});save();renderAnalysis();toast('Practice record deleted')}});
  document.getElementById('word-form').addEventListener('submit',async function(e){
    e.preventDefault();var word=document.getElementById('word-input').value.trim(),meaning=document.getElementById('meaning-input').value.trim(),example=document.getElementById('example-input').value.trim(),publish=document.getElementById('publish-word').checked,card={id:'v'+Date.now(),word:word,meaning:meaning,example:example,reviewStage:0,reviewDue:Date.now(),reviewCount:0,mastered:false,masteredAt:null};if(!word||!meaning)return;
    data.vocabulary.unshift(card);save();this.reset();resetWordLookup();vocabularyScope='private';vocabularyQuery='';vocabularySort='newest';vocabularyPage=1;document.getElementById('word-search').value='';document.getElementById('word-sort').value='newest';document.getElementById('word-dialog').close();renderVocabulary();renderReview();toast('Vocabulary card saved privately');
    if(publish&&publicVocabularyWriter){try{card.publicId=await publicVocabularyWriter({word:word,meaning:meaning,example:example});save();renderVocabulary();toast('Card saved privately and published')}catch(error){console.error('Public vocabulary publish failed',error);toast('Private card saved, but public publishing failed')}}
  });
  document.getElementById('lookup-word').addEventListener('click',lookupWord);
  document.getElementById('word-input').addEventListener('input',function(){if(autoMeaningValue)document.getElementById('meaning-input').value='';if(autoExampleValue)document.getElementById('example-input').value='';resetWordLookup();var word=this.value.trim();if(word.length>=2)wordLookupTimer=setTimeout(lookupWord,900)});
  document.getElementById('lookup-results').addEventListener('click',function(e){var option=e.target.closest('[data-lookup-meaning]');if(!option)return;document.getElementById('meaning-input').value=option.dataset.lookupMeaning;autoMeaningValue=option.dataset.lookupMeaning;if(option.dataset.lookupExample){document.getElementById('example-input').value=option.dataset.lookupExample;autoExampleValue=option.dataset.lookupExample}document.getElementById('meaning-input').focus()});
  document.getElementById('lookup-audio').addEventListener('click',function(){if(!wordLookupAudio)return;new Audio(wordLookupAudio).play().catch(function(){toast('Audio is unavailable')})});
  document.querySelector('.library-tabs').addEventListener('click',function(e){var button=e.target.closest('[data-library-scope]');if(!button)return;vocabularyScope=button.dataset.libraryScope;vocabularyPage=1;renderVocabulary()});
  document.getElementById('word-search').addEventListener('input',function(){vocabularyQuery=this.value.trim();vocabularyPage=1;renderVocabulary()});
  document.getElementById('word-sort').addEventListener('change',function(){vocabularySort=this.value;vocabularyPage=1;renderVocabulary()});
  document.getElementById('word-prev').addEventListener('click',function(){if(vocabularyPage>1){vocabularyPage--;renderVocabulary();document.getElementById('vocabulary').scrollIntoView({behavior:'smooth'})}});
  document.getElementById('word-next').addEventListener('click',function(){vocabularyPage++;renderVocabulary();document.getElementById('vocabulary').scrollIntoView({behavior:'smooth'})});
  document.getElementById('flashcard-grid').addEventListener('click',async function(e){
    var remove=e.target.closest('[data-word-delete]'),publish=e.target.closest('[data-publish-private]'),importButton=e.target.closest('[data-import-public]'),removePublic=e.target.closest('[data-delete-public]');
    if(remove){e.stopPropagation();if(confirm('Delete this private vocabulary card?')){data.vocabulary=data.vocabulary.filter(function(card){return card.id!==remove.dataset.wordDelete});save();renderVocabulary();renderReview();toast('Private vocabulary card deleted')}return}
    if(publish){e.stopPropagation();var privateCard=data.vocabulary.find(function(card){return card.id===publish.dataset.publishPrivate});if(!privateCard)return;if(!publicVocabularyWriter){toast('Sign in with Google before sharing a card');return}publish.disabled=true;try{privateCard.publicId=await publicVocabularyWriter({word:privateCard.word,meaning:privateCard.meaning,example:privateCard.example||''});save();renderVocabulary();toast('Card published to the Public Library')}catch(error){console.error('Public vocabulary publish failed',error);publish.disabled=false;toast('Public publishing failed. Check the Firestore rules.')}return}
    if(importButton){e.stopPropagation();if(importButton.disabled)return;var publicCard=publicVocabulary.find(function(card){return card.id===importButton.dataset.importPublic});if(!publicCard)return;var prior=data.publicReview[publicCard.id]||{};data.vocabulary.unshift({id:'v'+Date.now(),word:publicCard.word,meaning:publicCard.meaning,example:publicCard.example||'',publicSourceId:publicCard.id,reviewStage:Number(prior.reviewStage||0),reviewDue:Number(prior.reviewDue||Date.now()),reviewCount:Number(prior.reviewCount||0),reviewLast:Number(prior.reviewLast||0),mastered:Boolean(prior.mastered),masteredAt:prior.masteredAt||null});delete data.publicReview[publicCard.id];save();renderVocabulary();renderReview();toast('Public word added to your private library');return}
    if(removePublic){e.stopPropagation();if(!publicVocabularyDeleter){toast('Sign in before removing a public card');return}if(confirm('Remove this card from the Public Library? Your private copy will remain.')){try{await publicVocabularyDeleter(removePublic.dataset.deletePublic);data.vocabulary.forEach(function(card){if(card.publicId===removePublic.dataset.deletePublic)delete card.publicId});save();renderVocabulary();renderReview();toast('Public card removed')}catch(error){console.error('Public vocabulary delete failed',error);toast('Only the card owner can remove it.')}}return}
    if(e.target.closest('button'))return;var card=e.target.closest('[data-card]');if(card)advanceFlashcard(card)
  });
  document.getElementById('flashcard-grid').addEventListener('keydown',function(e){if(e.target.closest('button'))return;var card=e.target.closest('[data-card]');if(card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();advanceFlashcard(card)}});
  document.getElementById('mastered-search').addEventListener('input',function(){masteredQuery=this.value.trim();masteredPage=1;renderMasteredLibrary()});
  document.getElementById('mastered-prev').addEventListener('click',function(){if(masteredPage>1){masteredPage--;renderMasteredLibrary()}});
  document.getElementById('mastered-next').addEventListener('click',function(){masteredPage++;renderMasteredLibrary()});
  document.getElementById('mastered-list').addEventListener('click',function(e){var button=e.target.closest('[data-restore-word]');if(!button)return;var card=findReviewCard(button.dataset.restoreWord);if(!card)return;storeReviewCard(card,{mastered:false,masteredAt:null,reviewStage:0,reviewDue:Date.now()});save();renderVocabulary();updateReviewStats();renderMasteredLibrary();toast('Word returned to the review schedule')});
  document.getElementById('quiz-source').addEventListener('change',function(){data.quizSource=this.value;reviewActive=false;reviewQueue=[];reviewPosition=0;save();renderReview()});
  document.getElementById('start-review').addEventListener('click',function(){if(this.dataset.action==='add')openPage('vocabulary');else startReview()});
  document.getElementById('quiz-reveal').addEventListener('click',function(){var card=currentReviewCard();if(!card)return;document.getElementById('quiz-correct-answer').textContent=card.meaning;this.hidden=true;document.getElementById('quiz-result').hidden=false;document.getElementById('quiz-forgot').focus()});
  document.getElementById('quiz-forgot').addEventListener('click',function(){gradeReview(false)});document.getElementById('quiz-remembered').addEventListener('click',function(){gradeReview(true)});document.getElementById('quiz-mastered').addEventListener('click',masterReviewCard);
  document.getElementById('progress-public-toggle').addEventListener('change',function(){if(!cloudUser){this.checked=false;toast('Sign in with Google before sharing progress');return}data.progressPublic=this.checked;save();renderPrivacy();toast(this.checked?'Your progress summary is now visible':'Your progress summary is private')});
  document.getElementById('timer-toggle').onclick=function(){if(!data.timer){var first=data.tasks.find(function(t){return!t.done});if(first)startTask(first.id);else toast('Add a task first');return}if(data.timer.running){data.timer.remaining=remaining();data.timer.running=false}else{data.timer.endAt=Date.now()+data.timer.remaining*1000;data.timer.running=true}save();renderTimer()};
  document.getElementById('timer-reset').onclick=function(){if(data.timer&&confirm('Reset the current focus session?')){var task=data.tasks.find(function(t){return t.id===data.timer.taskId}),total=(task?task.minutes:25)*60;data.timer={taskId:task&&task.id,total:total,remaining:total,running:false};save();renderTimer()}};
  document.getElementById('finish-current').onclick=function(){if(!data.timer){toast('No task is currently running');return}var task=data.tasks.find(function(t){return t.id===data.timer.taskId});if(task){task.done=true;task.completedAt=new Date().toISOString();data.focusMinutes+=Math.max(1,Math.round(((data.timer.total||0)-remaining())/60))}data.timer=null;save();render();toast('Task completed')};
  document.getElementById('today-title').textContent=new Intl.DateTimeFormat('en-US',{month:'long',day:'numeric',weekday:'long'}).format(new Date());
  window.toeflAppBridge={
    getData:function(){return JSON.parse(JSON.stringify(data))},
    replaceData:function(value){if(!value||typeof value!=='object')return;var next=JSON.parse(JSON.stringify(value));if(!Array.isArray(next.tasks))next.tasks=[];if(!Array.isArray(next.vocabulary))next.vocabulary=[];if(!Array.isArray(next.performance))next.performance=[];if(!next.publicReview||typeof next.publicReview!=='object'||Array.isArray(next.publicReview))next.publicReview={};if(!['private','public','both'].includes(next.quizSource))next.quizSource='private';if(typeof next.progressPublic!=='boolean')next.progressPublic=false;if(typeof next.focusMinutes!=='number')next.focusMinutes=0;if(!('timer' in next))next.timer=null;next.vocabulary.forEach(function(card){if(typeof card.example!=='string')card.example='';if(typeof card.reviewStage!=='number')card.reviewStage=0;if(typeof card.reviewDue!=='number')card.reviewDue=0;if(typeof card.reviewCount!=='number')card.reviewCount=0;if(typeof card.mastered!=='boolean')card.mastered=Number(card.reviewStage||0)>=6});data=next;try{localStorage.setItem(storageKey,JSON.stringify(data))}catch(e){}resetPerformanceForm();render()},
    setCloudWriter:function(writer){cloudWriter=typeof writer==='function'?writer:null;if(!cloudWriter)clearTimeout(cloudSaveTimer)},
    setCloudUser:function(user){cloudUser=user&&user.uid?{uid:user.uid,displayName:user.displayName||'TOEFL Learner'}:null;updatePublishChoice();renderPrivacy();renderVocabulary()},
    setPublicVocabulary:function(cards){publicVocabulary=Array.isArray(cards)?cards:[];publicVocabularyState='ready';renderVocabulary();renderReview()},
    setPublicVocabularyState:function(state){publicVocabularyState=state||'error';renderVocabulary();renderReview()},
    setPublicProfiles:function(profiles){publicProfiles=Array.isArray(profiles)?profiles:[];publicProfileState='ready';renderPublicProfiles()},
    setPublicProfileState:function(state){publicProfileState=state||'error';renderPublicProfiles()},
    setPublicVocabularyWriter:function(writer){publicVocabularyWriter=typeof writer==='function'?writer:null;updatePublishChoice();renderVocabulary()},
    setPublicVocabularyDeleter:function(deleter){publicVocabularyDeleter=typeof deleter==='function'?deleter:null;renderVocabulary()},
    getPublicProgress:function(snapshot){return progressSharePayload(snapshot||data)},
    notify:toast
  };
  setInterval(function(){if(data.timer&&data.timer.running)renderTimer()},1000);setInterval(function(){if(reviewActive)updateReviewStats();else renderReview()},60000);resetPerformanceForm();updatePublishChoice();render();
})();
