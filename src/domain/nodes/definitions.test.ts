import { describe, expect, it } from 'vitest';
import {
  createNode, edgeRoleFor, getNodeDefinition, VIDEO_PORTS_BY_MODE, VIDEO_PORT_MODE, visibleInputPorts,
  type VideoMode,
} from './definitions';

const ALL_NODE_TYPES = [
  'audio', 'audio_source', 'chapter_script', 'character', 'character_profile', 'continuity', 'coverage', 'dub', 'expression', 'group', 'image',
  'image_source', 'inpaint', 'location_profile', 'location_variant', 'note', 'scene', 'scene_cast', 'script', 'shot_breakdown', 'shot_prompt',
  'text', 'text_source', 'turnaround', 'upscale', 'variant', 'video', 'video_source',
];

describe('node definitions', () => {
  it('registers the primitive nodes plus the business ones', () => {
    expect(ALL_NODE_TYPES.filter((type) => getNodeDefinition(type))).toEqual(ALL_NODE_TYPES);
  });

  it('每个节点都写清楚了产物是什么', () => {
    // 节点名字只说类别，用户看不出跑完会拿到手什么。
    // 少写一句，界面上就会出现一个「用途不明确」的节点。
    for (const type of ALL_NODE_TYPES) {
      const def = getNodeDefinition(type)!;
      expect(def.product.trim(), `${def.type} 没写产物说明`).not.toBe('');
      expect(def.product.length, `${def.type} 的产物说明太短`).toBeGreaterThan(4);
    }
  });

  it('文本素材节点只输出文本、不用跑模型', () => {
    const def = getNodeDefinition('text_source')!;
    expect(def.inputs).toEqual([]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['text', 'text']]);
    expect(def.actions).toEqual([]);
    const empty = createNode('text_source', { x: 0, y: 0 });
    expect(def.validate(empty, { providers: [] })[0]?.code).toBe('SOURCE_EMPTY');
    const filled = createNode('text_source', { x: 0, y: 0 }, { text: '角色设定' });
    expect(def.validate(filled, { providers: [] })).toEqual([]);
  });

  it('素材节点分图片 / 视频 / 音频三个：只输出、端口类型各不相同', () => {
    for (const [type, kind] of [['image_source', 'image'], ['video_source', 'video'], ['audio_source', 'audio']] as const) {
      const def = getNodeDefinition(type)!;
      expect(def.inputs).toEqual([]);
      expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([[kind, kind]]);
      expect(def.actions).toEqual([]);
      // 没选素材时要报错：这个节点不产出东西，下游会缺输入。
      const empty = createNode(type, { x: 0, y: 0 });
      expect(def.validate(empty, { providers: [] })[0]?.code).toBe('SOURCE_EMPTY');
      const filled = createNode(type, { x: 0, y: 0 }, { assetId: 'a1' });
      expect(def.validate(filled, { providers: [] })).toEqual([]);
    }
  });

  it('gives the character sheet node a layout and background choice', () => {
    const node = createNode('character', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ layout: 'landscape', background: 'white' });
    const def = getNodeDefinition('character')!;
    expect(def.actions[0].capability).toBe('image.generate');
    expect(def.inputs.map((port) => port.key)).toEqual(['prompt', 'references', 'negative']);
  });

  it('defines the chapter script node as a text node that reads an upstream chapter', () => {
    const def = getNodeDefinition('chapter_script')!;
    expect(def.actions[0].capability).toBe('text.chat');
    expect(def.inputs.map((port) => [port.key, port.dataType])).toEqual([['prompt', 'text']]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['script', 'script']]);
    const node = createNode('chapter_script', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ title: '', body: '', scriptId: '' });
    // 还没改编出来时只提醒，不拦着跑。
    expect(def.validate(node, { providers: [] })[0]?.severity).toBe('warning');
  });

  it('defines the location profile node as a text node that reads an upstream chapter', () => {
    const def = getNodeDefinition('location_profile')!;
    expect(def.actions[0].capability).toBe('text.chat');
    expect(def.inputs.map((port) => [port.key, port.dataType])).toEqual([['prompt', 'text']]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['text', 'text']]);
    const node = createNode('location_profile', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ sourceLabel: '', prompt: '', profile: '', data: '', subjectIds: [], written: {} });
    // 还没拆出来时只提醒，不拦着跑。
    expect(def.validate(node, { providers: [] })[0]?.severity).toBe('warning');
  });

  it('defines the location variant node as a text node that needs a location name', () => {
    const def = getNodeDefinition('location_variant')!;
    expect(def.actions[0].capability).toBe('text.chat');
    expect(def.inputs.map((port) => [port.key, port.dataType])).toEqual([['prompt', 'text']]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['text', 'text']]);
    const node = createNode('location_variant', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ locationName: '', variant: '', description: '', subjectId: '', written: '' });
    // 地点名是归并主体库的依据，缺了就得拦。
    expect(def.validate(node, { providers: [] })[0]?.code).toBe('LOCATION_NAME_EMPTY');
  });

  it('defines the character profile node as a text node that reads an upstream script', () => {
    const def = getNodeDefinition('character_profile')!;
    expect(def.actions[0].capability).toBe('text.chat');
    expect(def.inputs.map((port) => [port.key, port.dataType])).toEqual([['prompt', 'text']]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['text', 'text']]);
    const node = createNode('character_profile', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ characterName: '', profile: '', data: '' });
    // 角色名必填：没写拆谁，这个节点就没有意义。
    expect(def.validate(node, { providers: [] }).map((issue) => issue.code)).toContain('CHARACTER_NAME_EMPTY');
  });

  it('defines the shot breakdown node as a text node that reads an upstream script', () => {
    const def = getNodeDefinition('shot_breakdown')!;
    expect(def.actions[0].capability).toBe('text.chat');
    expect(def.inputs.map((port) => [port.key, port.dataType])).toEqual([['prompt', 'text']]);
    // 两个输出端口：给人看的清单，与给下游组装用的结构化结果。
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['shots', 'text'], ['data', 'text']]);
    const node = createNode('shot_breakdown', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ sourceLabel: '', prompt: '', profile: '', data: '' });
    // 还没拆出来时只提醒，不拦着跑。
    expect(def.validate(node, { providers: [] })[0]?.severity).toBe('warning');
  });

  it('defines the shot prompt node as a text node that reads shots and profiles', () => {
    const def = getNodeDefinition('shot_prompt')!;
    expect(def.actions[0].capability).toBe('text.chat');
    expect(def.inputs.map((port) => [port.key, port.dataType, port.multi])).toEqual([
      ['shots', 'text', undefined],
      ['profiles', 'text', true],
    ]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([
      ['prompt', 'text'],
      ['negative', 'text'],
    ]);
    const node = createNode('shot_prompt', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ shotIndex: 0, prompt: '', output: '' });
    expect(def.validate(node, { providers: [] })[0]?.severity).toBe('warning');
  });

  it('defines the scene sheet node as an image node with layout and state choices', () => {
    const def = getNodeDefinition('scene')!;
    expect(def.title).toBe('场景设定图');
    expect(def.category).toBe('scene');
    expect(def.actions[0].capability).toBe('image.generate');
    expect(def.inputs.map((port) => port.key)).toEqual(['prompt', 'references', 'negative']);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['image', 'image']]);
    // 设定图有自己的端口名：跟角色三视图对齐，资产库里一眼看出是设定稿。
    expect(def.outputs[0].label).toBe('设定图');
    const node = createNode('scene', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ locationName: '', layout: 'establish', state: '', size: '1536x1024' });
    // 没写场景描述时不许跑：出了图也不知道是什么地方。
    expect(def.validate(node, { providers: [] }).map((issue) => issue.code)).toContain('PROMPT_EMPTY');
    expect(def.validate(node, { providers: [], hasUpstreamPrompt: true })).toEqual([]);
  });

  it('场景角色合成：档案与参考图分四路进来，出一张成品画面', () => {
    const def = getNodeDefinition('scene_cast')!;
    expect(def.title).toBe('场景角色合成');
    expect(def.category).toBe('scene');
    expect(def.actions[0].capability).toBe('image.generate');
    // 两份档案 + 两组参考图：谁是谁靠端口名说清楚，不能混成一个「参考图」。
    expect(def.inputs.map((port) => [port.key, port.dataType, port.multi])).toEqual([
      ['prompt', 'text', undefined],
      ['characterProfile', 'text', true],
      ['locationProfile', 'text', true],
      ['characterRefs', 'image', true],
      ['sceneRefs', 'image', true],
      ['negative', 'text', undefined],
    ]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['image', 'image']]);
    const node = createNode('scene_cast', { x: 0, y: 0 });
    expect(node.data).toMatchObject({ locationName: '', prompt: '', negative: '', size: '1536x1024' });
    // 没写画面要求时不许跑：出了图也不知道这一镜要什么。
    expect(def.validate(node, { providers: [] }).map((issue) => issue.code)).toContain('PROMPT_EMPTY');
    // 接了档案就等于有了提示词素材：本地不写也该放行。
    expect(def.validate(node, { providers: [], hasUpstreamPrompt: true })).toEqual([]);
  });

  it('does not ask for a local prompt when the node already has an upstream one', () => {
    const def = getNodeDefinition('character')!;
    const node = createNode('character', { x: 0, y: 0 });
    expect(def.validate(node, { providers: [] }).map((issue) => issue.code)).toContain('PROMPT_EMPTY');
    // 接了上游提示词：本地不写也不该拦。
    expect(def.validate(node, { providers: [], hasUpstreamPrompt: true })).toEqual([]);
  });

  it('defines the inpaint node as an edit-only node with a required source port', () => {
    const def = getNodeDefinition('inpaint')!;
    expect(def.actions[0].capability).toBe('image.edit');
    expect(def.inputs.map((port) => port.key)).toEqual(['prompt', 'source', 'negative']);
    expect(def.inputs[1].required).toBe(true);
    expect(def.inputs[1].role).toBe('source_image');
    expect(createNode('inpaint', { x: 0, y: 0 }).data).toMatchObject({ maskAssetId: '' });
  });

  it('creates a video node without model-specific defaults', () => {
    const node = createNode('video', { x: 10, y: 20 });
    expect(node.id).toMatch(/^node_/);
    expect(node.typeVersion).toBe(1);
    expect(node.data).toMatchObject({ mode: 't2v', duration: 6, aspectRatio: '9:16' });
    // 分辨率与原生音频听目录里的模型参数，节点不写死。
    expect(node.data.resolution).toBeUndefined();
    expect(node.data.generateAudio).toBeUndefined();
  });

  it('only asks for a positive integer duration at the node level', () => {
    const def = getNodeDefinition('video')!;
    const base = createNode('video', { x: 0, y: 0 });
    const long = { ...base, data: { ...base.data, duration: 30 } };
    expect(def.validate(long, { providers: [] })).toEqual([]);
    const broken = { ...base, data: { ...base.data, duration: 0 } };
    expect(def.validate(broken, { providers: [] }).map((issue) => issue.code)).toContain('PARAM_DURATION_RANGE');
  });

  it('leaves the tts voice empty so the catalog default decides', () => {
    expect(createNode('audio', { x: 0, y: 0 }).data).toMatchObject({ voice: '' });
  });

  it('hides frame ports in reference mode and hides reference ports in firstLast mode', () => {
    const def = getNodeDefinition('video')!;
    const base = createNode('video', { x: 0, y: 0 });
    const firstLast = visibleInputPorts(def, { ...base, data: { ...base.data, mode: 'firstLast' } });
    const reference = visibleInputPorts(def, { ...base, data: { ...base.data, mode: 'reference' } });
    expect(firstLast.map((port) => port.key)).toEqual(['prompt', 'start', 'end', 'negative']);
    expect(reference.map((port) => port.key)).toEqual(['prompt', 'references', 'referenceVideo', 'referenceAudio', 'negative']);
  });

  it('文生视频模式不接受任何素材端口', () => {
    // 端口亮着却连不上、或连上了校验又报模式冲突，都会让节点永远跑不了。
    // 三种模式互斥：t2v 只有提示词。
    const def = getNodeDefinition('video')!;
    const base = createNode('video', { x: 0, y: 0 });
    const t2v = visibleInputPorts(def, { ...base, data: { ...base.data, mode: 't2v' } });
    // 负向约束是文本不是素材：三种模式都留着，连进来不用切模式。
    expect(t2v.map((port) => port.key)).toEqual(['prompt', 'negative']);
  });

  it('derives edge roles from the target port first', () => {
    const def = getNodeDefinition('video')!;
    const start = def.inputs.find((port) => port.key === 'start')!;
    const prompt = def.inputs.find((port) => port.key === 'prompt')!;
    const imageOut = getNodeDefinition('image')!.outputs[0];
    const textOut = getNodeDefinition('text')!.outputs[0];
    expect(edgeRoleFor(imageOut, start)).toBe('first_frame');
    expect(edgeRoleFor(textOut, prompt)).toBe('prompt');
  });

  it('模式表必须盖住视频节点的每一个输入端口', () => {
    // 端口可见性是按「白名单」过滤的：给视频节点加了新端口却忘了写进模式表，
    // 那个端口会在三种模式下全部消失，而且没有任何报错。
    // 这条断言就是那道防线。
    const def = getNodeDefinition('video')!;
    const ports = def.inputs.map((port) => port.key);
    const covered = [...new Set(Object.values(VIDEO_PORTS_BY_MODE).flat())].sort();
    expect(covered).toEqual([...ports].sort());
    // 素材端口必须写明归属模式：连线时才知道该把节点切到哪个模式。
    // 反查表由正查表推导，所以这里真正要守的是「一个端口只能属于一个模式」——
    // 写进两个模式会被推导悄悄取到后一个，切模式就会切错。
    const modes = Object.keys(VIDEO_PORTS_BY_MODE) as VideoMode[];
    for (const port of def.inputs) {
      // 提示词与负向约束三种模式都收：它们是文本不是素材，没有模式冲突，
      // 连进来也不该触发模式切换。
      if (port.key === 'prompt' || port.key === 'negative') continue;
      const owners = modes.filter((mode) => VIDEO_PORTS_BY_MODE[mode].includes(port.key));
      expect(owners, port.key).toHaveLength(1);
      expect(VIDEO_PORT_MODE[port.key], port.key).toBe(owners[0]);
    }
    // 表里也不能有节点上并不存在的端口。
    for (const key of Object.keys(VIDEO_PORT_MODE)) {
      expect(ports, key).toContain(key);
    }
  });
});

describe('画质增强节点', () => {
  it('视频进、视频出，跑的是超分能力', () => {
    const def = getNodeDefinition('upscale')!;
    expect(def.inputs.map((port) => [port.key, port.dataType, port.required])).toEqual([
      ['source', 'video', true],
    ]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['video', 'video']]);
    expect(def.actions).toEqual([{ key: 'enhance', label: '增强画质', capability: 'video.upscale' }]);
  });

  it('默认目标是 1080p，帧率留空表示保持原片', () => {
    const node = createNode('upscale', { x: 0, y: 0 });
    expect(node.data.resolution).toBe('1080p');
    expect(node.data.fps).toBeUndefined();
  });
});

describe('视频翻配节点', () => {
  it('视频进、视频出，跑的是翻配能力', () => {
    const def = getNodeDefinition('dub')!;
    expect(def.inputs.map((port) => [port.key, port.dataType, port.required])).toEqual([
      ['source', 'video', true],
    ]);
    expect(def.outputs.map((port) => [port.key, port.dataType])).toEqual([['video', 'video']]);
    expect(def.actions).toEqual([{ key: 'dub', label: '翻配音轨', capability: 'video.dub' }]);
  });

  it('默认翻成中文、关人声增强', () => {
    const node = createNode('dub', { x: 0, y: 0 });
    expect(node.data.targetLanguage).toBe('zh');
    expect(node.data.dialogueEnhancement).toBe('off');
  });
});
