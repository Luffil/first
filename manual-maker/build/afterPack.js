// 설치 파일에서 이 프로그램이 쓰지 않는 크롬 부품을 뺀다 (설치 후 약 30MB 절약).
//  - dxcompiler.dll · dxil.dll : WebGPU 전용 셰이더 컴파일러
//  - vk_swiftshader.dll · vulkan-1.dll · vk_swiftshader_icd.json : WebGL 을 그래픽카드 없이 흉내 내는 소프트웨어 대체품
// 화면 그리기는 그래픽카드(D3D11)와 d3dcompiler_47.dll 로 하므로 그대로 동작한다. 일부 웹사이트의 3D(WebGL)가 그래픽카드 없이 안 보일 수는 있다.
// 문제가 생기면 이 파일의 목록을 비우면 된다.
const fs = require('fs');
const path = require('path');

const DROP = ['dxcompiler.dll', 'dxil.dll', 'vk_swiftshader.dll', 'vulkan-1.dll', 'vk_swiftshader_icd.json'];

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  let saved = 0;
  for (const name of DROP) {
    const f = path.join(context.appOutDir, name);
    try { saved += fs.statSync(f).size; fs.unlinkSync(f); } catch (e) { /* 이 버전에 없으면 건너뜀 */ }
  }
  console.log(`  • afterPack: 안 쓰는 크롬 부품을 뺐어요 (${(saved / 1048576).toFixed(1)}MB)`);
};
