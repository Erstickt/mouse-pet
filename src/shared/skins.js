/*
 * 内置皮肤（纯配色 + 花纹），主进程和渲染进程共用。
 * 自定义皮肤见 README 的“自定义皮肤”一节。
 */
(function (root) {
  'use strict';

  var BUILTIN = {
    orange: {
      name: '橘猫', pattern: 'tabby',
      fur: '#f7a44c', fur2: '#fff2df', stripe: '#d97a28', tailTip: '#d97a28',
      earInner: '#ffb5a8', eye: '#a8d13f', nose: '#ff8fa0', tongue: '#ff7f95',
      outline: '#4b2d16', harness: '#e5484d', trim: '#ffd166'
    },
    tuxedo: {
      name: '奶牛猫', pattern: 'tuxedo',
      fur: '#2f2d33', fur2: '#fbfbfb', stripe: '#2f2d33', tailTip: '#2f2d33',
      earInner: '#f29a9a', eye: '#9bd45a', nose: '#ff9aa8', tongue: '#ff7f95',
      outline: '#151417', harness: '#3b82f6', trim: '#ffd166'
    },
    black: {
      name: '黑猫', pattern: 'solid',
      fur: '#34323b', fur2: '#45424e', stripe: '#34323b', tailTip: '#34323b',
      earInner: '#8a6470', eye: '#ffd23f', nose: '#c97b8a', tongue: '#ff7f95',
      outline: '#121114', harness: '#a855f7', trim: '#ffd166'
    },
    white: {
      name: '白猫', pattern: 'solid',
      fur: '#fdfbf7', fur2: '#ffffff', stripe: '#fdfbf7', tailTip: '#fdfbf7',
      earInner: '#ffc2c2', eye: '#6ec1ff', nose: '#ff9aa8', tongue: '#ff7f95',
      outline: '#5a4a42', harness: '#ff7aa2', trim: '#ffd166'
    },
    calico: {
      name: '三花', pattern: 'calico',
      fur: '#fdfaf5', fur2: '#ffffff', stripe: '#fdfaf5', tailTip: '#3a3432',
      patchA: '#e58a3a', patchB: '#3a3432',
      earInner: '#ffb5a8', eye: '#f0b429', nose: '#ff9aa8', tongue: '#ff7f95',
      outline: '#4b2d16', harness: '#10b981', trim: '#ffd166'
    },
    siamese: {
      name: '暹罗', pattern: 'point',
      fur: '#f3e3cc', fur2: '#fbf3e6', stripe: '#f3e3cc', tailTip: '#5a4033',
      point: '#5a4033', paw: '#5a4033',
      earInner: '#8a6a5a', eye: '#58b7ff', nose: '#6b4a3c', tongue: '#ff7f95',
      outline: '#3b2a20', harness: '#e5484d', trim: '#ffd166'
    },
    gray: {
      name: '蓝猫', pattern: 'solid',
      fur: '#8d97a6', fur2: '#a9b2bf', stripe: '#8d97a6', tailTip: '#8d97a6',
      earInner: '#d9a3a8', eye: '#f59e2b', nose: '#d98a96', tongue: '#ff7f95',
      outline: '#2f3540', harness: '#ef4444', trim: '#ffd166'
    }
  };

  root.PetSkins = { BUILTIN: BUILTIN };
})(typeof window !== 'undefined' ? window : globalThis);
