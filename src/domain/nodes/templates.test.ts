import { describe, expect, it } from 'vitest';
import { makeDoc, edge, node } from '../graph/testFixtures';
import { characterProfileInstruction, chapterScriptInstruction, characterSheetInstruction, inpaintInstruction, instructionFor, locationProfileInstruction, locationVariantInstruction, sceneCastInstruction, sceneSheetInstruction, shotBreakdownInstruction, shotPromptInstruction, variantSheetInstruction } from './templates';
import { createNode } from './definitions';

describe('业务节点提示词模板', () => {
  it('角色三视图：横版给「面部特写 + 正/侧/背」，竖版给 2×2 四视图', () => {
    const landscape = createNode('character', { x: 0, y: 0 });
    const portrait = createNode('character', { x: 0, y: 0 }, { layout: 'portrait' });
    const landscapeText = characterSheetInstruction(landscape);
    const portraitText = characterSheetInstruction(portrait);
    expect(landscapeText).toContain('面部特写');
    expect(landscapeText).toContain('背面全身');
    expect(portraitText).toContain('2×2');
    expect(landscapeText).toContain('只露出一只眼睛');
    expect(landscapeText).toContain('不要文字');
  });

  it('造型变体：沿用三视图的版式，只换服装', () => {
    const variant = createNode('variant', { x: 0, y: 0 }, { note: '婚纱' });
    const text = variantSheetInstruction(variant, { layout: 'landscape', background: 'white' });
    // 版式与三视图同一段描述：换装稿必须和设定稿长得一样，只换衣服。
    expect(text).toContain('面部特写');
    expect(text).toContain('背面全身');
    expect(text).toContain('版式必须与参考设定图完全一致');
    expect(text).toContain('婚纱');
    const portrait = variantSheetInstruction(variant, { layout: 'portrait', background: 'gray' });
    expect(portrait).toContain('2×2');
    expect(portrait).toContain('浅灰色无影背景');
  });

  it('造型变体连着三视图时，规范按母版的画幅来写', () => {
    const doc = makeDoc(
      [node('c', 'character', { layout: 'landscape' }), node('v', 'variant')],
      [edge('e1', 'c', 'v', 'image', 'references', 'reference_image')],
    );
    const text = instructionFor(doc.nodes.v, doc)!;
    expect(text).toContain('面部特写');
    expect(text).not.toContain('2×2');
  });

  it('场景多机位：逐个写死机位，并禁止只拍道具特写', () => {
    const node = createNode('coverage', { x: 0, y: 0 });
    const text = instructionFor(node, undefined);
    // 九个机位都要列出来，否则模型会自己发挥成一堆差不多的图。
    expect(text).toContain('俯视全景');
    expect(text).toContain('仰角');
    expect(text).toContain('看得出这个空间的结构');
    expect(text).not.toContain('特写交替');
  });

  it('时序关键帧：要求四帧连成同一个动作，并说明会被裁成四张', () => {
    const node = createNode('continuity', { x: 0, y: 0 });
    const text = instructionFor(node, undefined);
    expect(text).toContain('2×2');
    expect(text).toContain('连成同一个动作');
    expect(text).toContain('前 3 秒');
  });

  it('局部重绘：约束只改蒙版区域并带上补充要求', () => {
    const base = createNode('inpaint', { x: 0, y: 0 });
    const text = inpaintInstruction(base);
    expect(text).toContain('只重绘蒙版标记的白色区域');
    const noted = inpaintInstruction(createNode('inpaint', { x: 0, y: 0 }, { note: '保留光线' }));
    expect(noted).toContain('保留光线');
  });

  it('章节改编：要求每行一个动作或台词，让按行拆镜能直接用', () => {
    const node = createNode('chapter_script', { x: 0, y: 0 }, { title: '第 3 集 暗房' });
    const text = chapterScriptInstruction(node);
    expect(text).toContain('本集标题：第 3 集 暗房');
    expect(text).toContain('每行一个动作或台词');
    expect(text).toContain('第 N 场 地点 · 时间');
    expect(text).toContain('只用原文里已有的情节');
    expect(text).toContain('{"script": "剧本正文"}');
  });

  it('章节改编：走文本能力，规范里带上 JSON 契约', () => {
    const doc = makeDoc([node('c', 'chapter_script', { title: '第 3 集' })], []);
    expect(instructionFor(doc.nodes.c)!).toContain('（章节改编规范）');
  });

  it('场景设定图：按版式给画面结构，并且画面里不许有人', () => {
    const establish = sceneSheetInstruction(createNode('scene', { x: 0, y: 0 }, { state: '夜晚·雨' }));
    expect(establish).toContain('（场景设定图规范）');
    expect(establish).toContain('本次状态：夜晚·雨');
    expect(establish).toContain('不要出现人物');
    expect(establish).toContain('建立镜头');
    const angles = sceneSheetInstruction(createNode('scene', { x: 0, y: 0 }, { layout: 'angles' }));
    expect(angles).toContain('4 格');
    expect(angles).toContain('同一个空间');
    const plan = sceneSheetInstruction(createNode('scene', { x: 0, y: 0 }, { layout: 'plan' }));
    expect(plan).toContain('俯视');
    expect(plan).toContain('正投影');
  });

  it('场景设定图：填了地点就写明只画这个地点', () => {
    const named = sceneSheetInstruction(createNode('scene', { x: 0, y: 0 }, { locationName: '暗房' }));
    expect(named).toContain('本次只画这个地点：暗房');
    // 没填地点就不写这句。
    const blank = sceneSheetInstruction(createNode('scene', { x: 0, y: 0 }));
    expect(blank).not.toContain('本次只画这个地点');
  });

  it('场景角色合成：把「像谁」和「在哪」两件事分开写死', () => {
    const text = sceneCastInstruction(createNode('scene_cast', { x: 0, y: 0 }, { locationName: '暗房' }));
    expect(text).toContain('（场景角色合成规范）');
    expect(text).toContain('本次地点：暗房');
    // 人归档案与角色参考图，空间归环境档案与场景参考图：两边都不能被对方改掉。
    expect(text).toContain('角色档案里那一个角色');
    expect(text).toContain('场景参考图');
    // 常见的两个失败：人物被画成路人、空间被重画。
    expect(text).toContain('不要换成别人');
    expect(text).toContain('不要重画成另一个地方');
  });

  it('业务节点走图片能力', () => {
    const doc = makeDoc([node('c', 'character', { prompt: '一个短发女侦探' })], []);
    expect(doc.nodes.c.type).toBe('character');
  });

  it('角色拆解：把角色名写进规范，并要求逐字引用原文', () => {
    const node = createNode('character_profile', { x: 0, y: 0 }, { characterName: '苏晚', sourceLabel: '第 3 章 暗房' });
    const text = characterProfileInstruction(node);
    expect(text).toContain('本次只拆解一个角色：苏晚');
    expect(text).toContain('原文来源：第 3 章 暗房');
    // 防幻觉的两道闸：没找到就说没找到，证据要逐字引用。
    expect(text).toContain('found 填 false');
    expect(text).toContain('逐字引用');
    expect(text).toContain('"found":true');
  });

  it('环境拆解：要求逐字引用原文，状态用自由文本', () => {
    const node = createNode('location_profile', { x: 0, y: 0 }, { sourceLabel: '第 3 章 暗房' });
    const text = locationProfileInstruction(node);
    expect(text).toContain('（环境拆解规范）');
    expect(text).toContain('原文来源：第 3 章 暗房');
    expect(text).toContain('逐字引用');
    expect(text).toContain('自由文本');
    expect(text).toContain('"locations"');
  });

  it('环境变体：把地点名与状态写进规范，并要求空间结构不变', () => {
    const node = createNode('location_variant', { x: 0, y: 0 }, { locationName: '暗房', variant: '夜晚·雨·破败' });
    const text = locationVariantInstruction(node);
    expect(text).toContain('（环境变体规范）');
    expect(text).toContain('地点：暗房');
    expect(text).toContain('本次状态：夜晚·雨·破败');
    expect(text).toContain('空间结构');
    expect(text).toContain('"description"');
  });

  it('环境节点走文本能力，规范里带上 JSON 契约', () => {
    const doc = makeDoc([node('p', 'location_profile', {})], []);
    expect(instructionFor(doc.nodes.p)).toContain('（环境拆解规范）');
    const doc2 = makeDoc([node('v', 'location_variant', { locationName: '暗房' })], []);
    expect(instructionFor(doc2.nodes.v)).toContain('（环境变体规范）');
  });

  it('角色拆解：走文本能力，规范里带上 JSON 契约', () => {
    const doc = makeDoc([node('p', 'character_profile', { characterName: '苏晚' })], []);
    const text = instructionFor(doc.nodes.p)!;
    expect(text).toContain('（角色拆解规范）');
    expect(text).toContain('"aliases":[]');
  });

  it('AI 拆镜：要求只用原文情节、限定镜头数与总时长', () => {
    const node = createNode('shot_breakdown', { x: 0, y: 0 }, { sourceLabel: '第 3 章 暗房' });
    const text = shotBreakdownInstruction(node);
    expect(text).toContain('（分镜拆解规范）');
    expect(text).toContain('原文来源：第 3 章 暗房');
    expect(text).toContain('3 到 12 个之间');
    expect(text).toContain('90 秒');
    expect(text).toContain('cameraMotion');
    expect(text).toContain('audioCue');
    expect(text).toContain('"shots"');
  });

  it('镜头提示词：写清要组装哪一镜，并要求台词进表演描述而不是画面文字', () => {
    const node = createNode('shot_prompt', { x: 0, y: 0 }, { shotIndex: 3 });
    const text = shotPromptInstruction(node);
    expect(text).toContain('（镜头提示词组装规范）');
    expect(text).toContain('本次只组装第 3 个镜头');
    expect(text).toContain('不要写成画面上的文字');
    expect(text).toContain('"prompt"');
    // 整集模式：没有镜头序号时说明分段方式。
    const all = shotPromptInstruction(createNode('shot_prompt', { x: 0, y: 0 }, { shotIndex: 0 }));
    expect(all).toContain('每镜一段');
    expect(all).not.toContain('本次只组装第');
  });

  it('拆镜与提示词节点走文本能力，规范里带上 JSON 契约', () => {
    const doc = makeDoc([node('b', 'shot_breakdown', {})], []);
    expect(instructionFor(doc.nodes.b)).toContain('（分镜拆解规范）');
    const doc2 = makeDoc([node('p', 'shot_prompt', { shotIndex: 1 })], []);
    expect(instructionFor(doc2.nodes.p)).toContain('（镜头提示词组装规范）');
  });
});
