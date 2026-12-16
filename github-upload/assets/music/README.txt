====================================================================
  《搖滾節拍！樂理英雄》真實 MP3 音樂放置指南 (assets/music/)
====================================================================

只要把你生成的 MP3 檔案命名如下並放進這個資料夾，遊戲就會自動啟用
商業級真實音軌（支援 Easy 0.75x / Normal 1.0x / Hard 1.25x 變速不走音）！
若某個檔案尚未放入，系統會自動降級使用原本內建合成器，完全不會報錯。

【對應檔名清單】
1. menu.mp3     — 主選單循環背景音樂
2. stage-1.mp3  — 第 1 關（4/4 拍，98 BPM，C 大調 J-Rock）
3. stage-2.mp3  — 第 2 關（4/4 拍，102 BPM，D 大調 Synth-Rock）
4. stage-3.mp3  — 第 3 關（3/4 拍，104 BPM，G 大調 搖滾圓舞曲）
5. stage-4.mp3  — 第 4 關（6/8 拍，152 八分拍 / 51 附點四分拍，C 小調 凱爾特金屬）

--------------------------------------------------------------------
【Suno AI / Udio 推薦生成指令（直接複製貼上，記得勾選 Instrumental 純音樂）】
--------------------------------------------------------------------

▶ menu.mp3（主選單熱血 BGM）
Upbeat Japanese anime pop-rock instrumental, energetic electric guitar riff, punchy live acoustic drums, bright synth, festival arena rock vibe, 124 BPM, 4/4 time, no vocals, crisp studio mix

▶ stage-1.mp3（第 1 關：98 BPM, 4/4）
Catchy upbeat J-Rock instrumental, bright overdrive electric guitar, steady 4/4 rock drum groove, driving bassline, C major, strict 98 BPM, no vocals, studio mastered

▶ stage-2.mp3（第 2 關：102 BPM, 4/4）
Funky energetic synth-rock instrumental, groovy syncopated electric guitar and analog synth, tight punchy drums, D major, strict 102 BPM, 4/4 time, no vocals

▶ stage-3.mp3（第 3 關：104 BPM, 3/4 圓舞曲）
Emotional rock ballad waltz instrumental in 3/4 time signature, lush electric piano, soaring electric guitar melody, sweeping arena drums, G major, strict 104 BPM, no vocals

▶ stage-4.mp3（第 4 關：6/8 複合拍號）
Epic Celtic folk metal anthem instrumental in compound 6/8 time signature, heroic flute and distorted electric guitar duet, galloping heavy drums, C minor, strict 6/8 groove, no vocals

--------------------------------------------------------------------
【對拍微調小貼士】
如果某首 MP3 開頭有一小段空白（例如 0.45 秒後才進第 1 拍），只需打開
src/charts/stages.js 修改該關卡的 `firstBeatSec: 0.45` 即可毫秒對齊！
====================================================================
