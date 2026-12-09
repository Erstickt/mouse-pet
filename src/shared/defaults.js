/*
 * 默认配置与默认台词（主进程和渲染进程共用）。
 * 用户配置 config.json 会和这里的默认值合并：只接受类型一致的字段，写错了也不会崩。
 */
(function (root) {
  'use strict';

  root.PetDefaults = {
    CONFIG: {
      pet: { enabled: true, openAtLogin: false, hotkey: '' },
      rope: { length: 170, segments: 16, width: 3, color: '#d9a760', outline: '#6b4423', anchorX: 0, anchorY: 0 },
      cat: { skin: 'orange', size: 1, autoScale: true, colors: {} },
      physics: { gravity: 1, damping: 1, swing: 1 },
      behavior: { cheeky: 2, speech: true, sleepAfter: 25, dizzy: 1, antic: true },
      speech: { font: '', lines: {} }
    },

    // 台词：每一类是一个数组，用户可以在 config.json 的 speech.lines 里按类覆盖
    LINES: {
      idle: ['就这？', '略略略~', '你打不着我', '在忙？', '就这速度？', '你急了？', '继续啊', '别停啊', '我在这儿呢', '喵？（嘲讽）'],
      taunt: ['略略略~', '就这？', '你打不着我', '来追我呀', '就这？'],
      butt: ['看什么看~', '拍我屁股？', '略略略', '闻闻？'],
      swing: ['呜呼~', '再快点！', '飞起来啦', '喵呜——', '好耶'],
      dizzy: ['别甩了…', '要吐了', '晕…晕…', '你够了没'],
      annoyed: ['再甩试试？', '喵的！', '信不信我挠你', '别晃了！'],
      sleep: ['Zzz', '呼噜…', '别吵…', '小鱼干…'],
      landed: ['落地了', '腿都麻了', '就这？', '终于'],
      wake: ['喵？', '醒了醒了', '谁在动'],
      poke: ['喵？', '别戳我', '干嘛？', '手痒？', '再戳试试']
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
