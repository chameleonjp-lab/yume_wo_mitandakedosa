/* No network requests; the user confirms any X post. */
(function (global) {
  'use strict';
  const title = '🌠夢を見たんだけどさ🌠';
  const tags = '#夢を見たんだけどさ #ゲーム制作';
  const copy = {
    ja: ['Xでシェア','流星を避け、赤い流星を壊して🍶を拾うスコアゲーム。','クリア','リタイア','今回のスコア','点'],
    en: ['Share on X','Dodge meteors, break red ones and catch 🍶 in this score game.','Clear','Retired','This score','pts'],
    es: ['Compartir en X','Esquiva meteoros, rompe los rojos y atrapa 🍶 para sumar puntos.','Completado','Abandono','Puntuación actual','ptos'],
    'pt-BR': ['Compartilhar no X','Desvie dos meteoros, destrua os vermelhos e pegue 🍶 para pontuar.','Concluído','Desistência','Pontuação atual','pts'],
    'zh-Hans': ['分享到X','躲避流星、击碎红色流星，接住🍶来得分。','通关','退出','本次分数','分'],
    fr: ['Partager sur X','Évitez les météores, brisez les rouges et attrapez 🍶 pour marquer.','Terminé','Abandon','Score actuel','pts'],
    de: ['Auf X teilen','Weiche Meteoren aus, zerstöre rote Meteore und fange 🍶 für Punkte.','Geschafft','Aufgegeben','Aktuelle Punktzahl','Punkte'],
    ko: ['X에 공유','유성을 피하고 빨간 유성을 부수며 🍶을 받아 점수를 얻으세요.','클리어','중도 종료','이번 점수','점'],
    ru: ['Поделиться в X','Уклоняйтесь от метеоров, разбивайте красные и ловите 🍶 ради очков.','Завершено','Выход','Текущий счёт','очк.'],
    it: ['Condividi su X','Schiva le meteore, distruggi quelle rosse e raccogli 🍶 per fare punti.','Completato','Ritirato','Punteggio attuale','punti'],
    'zh-Hant': ['分享到X','躲避流星、擊碎紅色流星，接住🍶來得分。','過關','退出','本次分數','分'],
    id: ['Bagikan di X','Hindari meteor, hancurkan yang merah, dan tangkap 🍶 untuk meraih skor.','Selesai','Berhenti','Skor kali ini','poin'],
    tr: ['X’te paylaş','Meteorlardan kaç, kırmızıları parçala ve puan için 🍶 yakala.','Tamamlandı','Bırakıldı','Bu oyunun puanı','puan'],
    vi: ['Chia sẻ trên X','Né thiên thạch, phá thiên thạch đỏ và đón 🍶 để ghi điểm.','Hoàn thành','Bỏ cuộc','Điểm lượt này','điểm'],
    th: ['แชร์บน X','หลบอุกกาบาต ทำลายลูกสีแดง และรับ 🍶 เพื่อเก็บคะแนน','ผ่านแล้ว','ออกจากเกม','คะแนนครั้งนี้','แต้ม']
  };
  const text = language => copy[language] || copy.en;
  function makeShareText(language, url, result) {
    const words = text(language);
    const lines = [title];
    if (result) {
      if (!Number.isFinite(result.score) || !['clear','retire'].includes(result.resultType)) throw new TypeError('Unconfirmed result');
      lines.push(result.resultType === 'clear' ? words[2] : words[3]);
      lines.push(words[4] + ': ' + Math.round(result.score) + ' ' + words[5]);
    } else lines.push(words[1]);
    lines.push(tags, url);
    return lines.join('\n');
  }
  let nextOpenAt = -Infinity;
  function openShare(language, url, result, open, fallback, now = Date.now) {
    const body = makeShareText(language, url, result);
    const stamp = now();
    if (stamp < nextOpenAt) return { status: 'suppressed' };
    nextOpenAt = stamp + 500;
    const intent = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(body);
    let popup = null;
    try {
      // Obtain an observable handle synchronously, then sever its opener before navigation.
      popup = open('about:blank', '_blank');
      if (!popup) throw new Error('Popup blocked');
      popup.opener = null;
      if (popup.opener !== null) throw new Error('Opener isolation failed');
      const link = popup.document.createElement('a');
      link.href = intent;
      link.target = '_self';
      link.rel = 'noreferrer';
      link.referrerPolicy = 'no-referrer';
      popup.document.body.appendChild(link);
      link.click();
      return { status: 'opened' };
    } catch (_) {
      if (popup) { try { popup.close(); } catch (_) {} }
      fallback(body);
      return { status: 'fallback' };
    }
  }
  const imageCopy = {
    ja:['結果画像を保存','保存した画像をXの投稿に添付できます。','結果画像を作成できませんでした。','共有をキャンセルしました。'],
    en:['Save result image','Attach the saved image to your X post.','Could not create the result image.','Sharing cancelled.'],
    es:['Guardar imagen del resultado','Adjunta la imagen guardada a tu publicación en X.','No se pudo crear la imagen.','Se canceló la acción de compartir.'],
    'pt-BR':['Salvar imagem do resultado','Anexe a imagem salva à sua publicação no X.','Não foi possível criar a imagem.','Compartilhamento cancelado.'],
    'zh-Hans':['保存结果图片','请将已保存的图片附到 X 帖子中。','无法生成结果图片。','已取消分享。'],
    fr:['Enregistrer l’image du résultat','Joignez l’image enregistrée à votre publication sur X.','Impossible de créer l’image.','Partage annulé.'],
    de:['Ergebnisbild speichern','Hänge das gespeicherte Bild an deinen X-Beitrag an.','Das Ergebnisbild konnte nicht erstellt werden.','Teilen abgebrochen.'],
    ko:['결과 이미지 저장','저장한 이미지를 X 게시물에 첨부하세요.','결과 이미지를 만들지 못했습니다.','공유가 취소되었습니다.'],
    ru:['Сохранить изображение результата','Прикрепите сохранённое изображение к записи в X.','Не удалось создать изображение.','Отправка отменена.'],
    it:['Salva immagine del risultato','Allega l’immagine salvata alla pubblicazione su X.','Impossibile creare l’immagine.','Condivisione annullata.'],
    'zh-Hant':['儲存結果圖片','請將已儲存的圖片附加到 X 貼文。','無法建立結果圖片。','已取消分享。'],
    id:['Simpan gambar hasil','Lampirkan gambar yang disimpan ke postingan X.','Gambar hasil tidak dapat dibuat.','Berbagi dibatalkan.'],
    tr:['Sonuç görselini kaydet','Kaydedilen görseli X gönderine ekle.','Sonuç görseli oluşturulamadı.','Paylaşım iptal edildi.'],
    vi:['Lưu ảnh kết quả','Đính kèm ảnh đã lưu vào bài đăng trên X.','Không thể tạo ảnh kết quả.','Đã hủy chia sẻ.'],
    th:['บันทึกภาพผลลัพธ์','แนบภาพที่บันทึกไว้ในโพสต์บน X','สร้างภาพผลลัพธ์ไม่ได้','ยกเลิกการแชร์แล้ว'],
  };
  const imageLabels = language => imageCopy[language] || imageCopy.en;

  function resultImage(data) {
    const canvas=document.createElement('canvas');
    canvas.width=1200;canvas.height=942;
    const ctx=canvas.getContext('2d');
    if(!ctx)return Promise.reject(new Error('Canvas is unavailable'));
    const sky=ctx.createLinearGradient(0,0,0,942);
    sky.addColorStop(0,'#07183f');sky.addColorStop(.62,'#080f27');sky.addColorStop(1,'#060815');
    ctx.fillStyle=sky;ctx.fillRect(0,0,1200,942);
    const glow=ctx.createRadialGradient(190,120,8,190,120,335);
    glow.addColorStop(0,'#79e4ff37');glow.addColorStop(1,'#79e4ff00');
    ctx.fillStyle=glow;ctx.fillRect(0,0,1200,942);
    function box(x,y,w,h,r,fill,stroke){
      ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();
      if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=2;ctx.stroke();}
    }
    function write(value,x,y,size,max,ink,align='left',weight=700){
      ctx.fillStyle=ink;ctx.textAlign=align;ctx.textBaseline='middle';
      for(let s=size;s>=14;s-=2){
        ctx.font=`${weight} ${s}px system-ui,-apple-system,"Noto Sans CJK JP","Noto Color Emoji",sans-serif`;
        if(ctx.measureText(value).width<=max) break;
      }
      ctx.fillText(value,x,y,max);
    }
    const card=ctx.createLinearGradient(0,30,0,910);
    card.addColorStop(0,'#162142f5');card.addColorStop(1,'#0a0e1ef5');
    box(30,30,1140,882,36,card,'#607296');
    write(data.title,600,86,44,1050,'#fff','center',900);
    write(data.resultLabel,72,145,25,990,'#9ed8ff');
    write(data.result,72,198,50,1040,'#fff','left',900);
    box(72,235,1056,143,20,'#ffffff15');
    write(data.score,600,309,88,987,'#b9f7ff','center',900);
    for(let i=0;i<data.rows.length;i++){
      const [label,value]=data.rows[i];
      const x=72+(i%2)*535,y=410+Math.floor(i/2)*80;
      box(x,y,521,66,14,'#ffffff12');
      write(label,x+15,y+33,27,298,'#eaf2ff');
      write(value,x+504,y+33,35,183,'#fff','right',800);
    }
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if(blob?.size>0&&blob.type==='image/png')resolve(blob);else reject(new Error('PNG creation failed'));
    },'image/png'));
  }

  function resultPayload(language,url,result,formattedScore,file){
    const words=text(language);
    return {
      title,text:[title,result.resultType==='clear'?words[2]:words[3],words[4]+': '+formattedScore,tags].join('\n'),
      url,files:[file]
    };
  }

  function resultIntent(payload) {
    const intent=new URL('https://x.com/intent/post');
    intent.searchParams.set('text',payload.text);
    intent.searchParams.set('url',payload.url);
    return intent.href;
  }
  global.YumeShare = Object.freeze({ text, makeShareText, openShare, imageLabels, resultImage, resultPayload, resultIntent });
})(globalThis);
