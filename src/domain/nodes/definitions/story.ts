import type {
  ChapterScriptNodeData, CharacterProfileNodeData, Issue, LocationProfileNodeData, LocationVariantNodeData,
  NodeDefinition, ScriptNodeData, ShotBreakdownNodeData, ShotPromptNodeData,
} from '../types';
import { missing } from './kit';


/**
 * 剧本节点。
 *
 * 它是「内容节点」：正文与节拍写在节点里，可以直接连给下游的文本输入端口，
 * 不需要先跑一次。跑一次（text.chat）则让模型按「创作要求」重写正文与节拍，
 * 运行结果会回填到这两个字段里，下游随即拿到新内容。
 */
function scriptNode(): NodeDefinition<ScriptNodeData> {
  return {
    type: 'script', typeVersion: 1, product: '剧本正文与节拍，可直接连给下游', title: '剧本', category: 'script',
    inputs: [
      { key: 'idea', label: '灵感', dataType: 'text', role: 'prompt' },
      { key: 'reference', label: '参考', dataType: 'text', role: 'prompt', multi: true },
    ],
    outputs: [
      { key: 'script', label: '剧本', dataType: 'script', role: 'script' },
      { key: 'beats', label: '节拍', dataType: 'beat', role: 'beat' },
    ],
    fields: [
      { key: 'title', label: '标题', type: 'text' },
      { key: 'prompt', label: '创作要求', type: 'textarea', placeholder: '题材、时长、主角、风格；留空则只用上游灵感' },
      { key: 'body', label: '正文', type: 'textarea', placeholder: '剧本正文，可直接连给下游节点' },
      { key: 'beats', label: '节拍', type: 'textarea', placeholder: '每行一个节拍；可留空，由模型生成' },
    ],
    createDefaults: () => ({ title: '', prompt: '', body: '', beats: '', providerId: '', model: '' }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.body ?? '').trim() && !String(node.data.beats ?? '').trim()) {
        issues.push({
          code: 'SCRIPT_EMPTY',
          message: '正文与节拍都是空的：连给下游前请先填写，或运行一次让模型生成',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成剧本', capability: 'text.chat' }],
  };
}


/**
 * 角色拆解节点。
 *
 * 输入是剧本或小说原文（通常从文本素材节点连过来），节点字段里写明要拆哪个角色，
 * 跑一次（text.chat）就让模型按《角色拆解规范》抽出这个角色的设定，
 * 结果回填到「档案正文」与「结构化结果」两个字段。
 *
 * 它同样是「内容节点」：档案正文写在节点里，不跑也能直连下游的提示词端口。
 */
function characterProfileNode(): NodeDefinition<CharacterProfileNodeData> {
  return {
    type: 'character_profile', typeVersion: 1, product: '一个角色的设定档案：文字正文加结构化 JSON', title: '角色拆解', category: 'character',
    inputs: [
      { key: 'prompt', label: '原文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'text', label: '角色档案', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'characterName', label: '角色名', type: 'text', placeholder: '要拆解的角色，如：苏晚' },
      { key: 'sourceLabel', label: '来源标记', type: 'text', placeholder: '例如「第 3 章 暗房」，可留空' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范拆解' },
      { key: 'profile', label: '角色档案正文', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'data', label: '结构化结果（JSON）', type: 'textarea', placeholder: '运行后回填，供人工核对与跨章归并' },
    ],
    createDefaults: () => ({
      characterName: '', sourceLabel: '', prompt: '', profile: '', data: '',
      subjectId: '', written: {},
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.characterName ?? '').trim()) {
        issues.push(missing('CHARACTER_NAME_EMPTY', '请填写要拆解的角色名'));
      }
      if (!String(node.data.profile ?? '').trim()) {
        issues.push({
          code: 'CHARACTER_PROFILE_EMPTY',
          message: '还没有档案：连上原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'extract', label: '拆解角色', capability: 'text.chat' }],
  };
}


/**
 * 章节改编节点。
 *
 * 输入是整章原文（通常从文本素材节点连过来），跑一次（text.chat）
 * 就把这一章压成一集短剧剧本，回填到「剧本正文」字段。
 *
 * 规范要求「每行一个动作或台词」：生产线的拆镜草案按非空行切镜头，
 * 这样改编完的正文能直接被拆成镜头，不用再手工整理。
 */
function chapterScriptNode(): NodeDefinition<ChapterScriptNodeData> {
  return {
    type: 'chapter_script', typeVersion: 1, product: '一章原文改编成的一集短剧正文（每行一个动作或台词）', title: '章节改编', category: 'script',
    inputs: [
      { key: 'prompt', label: '章节原文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'script', label: '剧本正文', dataType: 'script', role: 'script' },
    ],
    fields: [
      { key: 'title', label: '集标题', type: 'text', placeholder: '例如：第 3 集 暗房' },
      { key: 'prompt', label: '改编要求', type: 'textarea', placeholder: '题材、时长、主角、风格；留空则按规范改编' },
      { key: 'body', label: '剧本正文', type: 'textarea', placeholder: '改编后的剧本正文，可直接写入剧本库' },
    ],
    createDefaults: () => ({ title: '', prompt: '', body: '', scriptId: '', providerId: '', model: '' }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.body ?? '').trim()) {
        issues.push({
          code: 'CHAPTER_SCRIPT_EMPTY',
          message: '还没有剧本：连上章节原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '改编章节', capability: 'text.chat' }],
  };
}


/**
 * 环境拆解节点。
 *
 * 输入是整章原文，跑一次（text.chat）就把这一章出现过的拍摄地点抽出来，
 * 回填到「环境档案正文」与「结构化结果」两个字段。
 *
 * 地点身份和地点状态分两层：地点身份进主体库（一个地点一条主体），
 * 地点状态（早晚、阴晴、新旧）是这条主体的下一个版本。
 */
function locationProfileNode(): NodeDefinition<LocationProfileNodeData> {
  return {
    type: 'location_profile', typeVersion: 1, product: '这一章出现过的地点档案：文字正文加结构化 JSON', title: '环境拆解', category: 'scene',
    inputs: [
      { key: 'prompt', label: '章节原文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'text', label: '环境档案', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'sourceLabel', label: '来源标记', type: 'text', placeholder: '例如「第 3 章 暗房」，可留空' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范拆解' },
      { key: 'profile', label: '环境档案正文', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'data', label: '结构化结果（JSON）', type: 'textarea', placeholder: '运行后回填，供人工核对' },
    ],
    createDefaults: () => ({
      sourceLabel: '', prompt: '', profile: '', data: '',
      subjectIds: [], written: {},
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.profile ?? '').trim()) {
        issues.push({
          code: 'LOCATION_PROFILE_EMPTY',
          message: '还没有环境档案：连上原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'extract', label: '拆解环境', capability: 'text.chat' }],
  };
}


/**
 * 环境变体节点。
 *
 * 输入是环境档案（上游连过来）+ 一句变体要求（自由文本，例如「夜晚·雨·破败」），
 * 跑一次（text.chat）就得到这个地点在这个状态下的设定描述。
 *
 * 它不产出新地点：写进主体库时是给同一条地点主体追加一个新版本。
 */
function locationVariantNode(): NodeDefinition<LocationVariantNodeData> {
  return {
    type: 'location_variant', typeVersion: 1, product: '同一个地点在某个状态下的描述文字（不是图）', title: '环境变体', category: 'scene',
    inputs: [
      { key: 'prompt', label: '环境档案', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'text', label: '变体描述', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'locationName', label: '地点名', type: 'text', placeholder: '这个变体属于哪个地点，如：暗房' },
      { key: 'variant', label: '变体要求', type: 'textarea', placeholder: '自由写：如「夜晚·雨·破败」「白天·晴·崭新」' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范改写' },
      { key: 'description', label: '变体描述', type: 'textarea', placeholder: '运行后回填；也可以手写' },
    ],
    createDefaults: () => ({
      locationName: '', variant: '', prompt: '', description: '',
      subjectId: '', written: '',
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.locationName ?? '').trim()) {
        issues.push(missing('LOCATION_NAME_EMPTY', '请填写变体所属的地点名'));
      }
      if (!String(node.data.description ?? '').trim()) {
        issues.push({
          code: 'LOCATION_VARIANT_EMPTY',
          message: '还没有变体描述：连上环境档案并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'generate', label: '生成变体', capability: 'text.chat' }],
  };
}


/**
 * AI 拆镜节点。
 *
 * 输入是整章原文或剧本正文，跑一次（text.chat）就把这一集拆成镜头列表，
 * 回填到「分镜清单正文」与「结构化结果」两个字段。
 *
 * 它同样是「内容节点」：分镜清单写在节点里，不跑也能直连下游的提示词端口。
 */
function shotBreakdownNode(): NodeDefinition<ShotBreakdownNodeData> {
  return {
    type: 'shot_breakdown', typeVersion: 1, product: '一集的镜头清单：景别、运镜、时长、动作、台词', title: 'AI 拆镜', category: 'shot',
    inputs: [
      { key: 'prompt', label: '章节原文 / 剧本正文', dataType: 'text', role: 'prompt' },
    ],
    outputs: [
      { key: 'shots', label: '分镜清单', dataType: 'text', role: 'prompt' },
      { key: 'data', label: '结构化镜头', dataType: 'text', role: 'prompt' },
    ],
    fields: [
      { key: 'sourceLabel', label: '来源标记', type: 'text', placeholder: '例如「第 3 章 暗房」，可留空' },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '留空则只按规范拆解' },
      { key: 'profile', label: '分镜清单正文', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'data', label: '结构化结果（JSON）', type: 'textarea', placeholder: '运行后回填，供人工核对与下游组装' },
    ],
    createDefaults: () => ({
      sourceLabel: '', prompt: '', profile: '', data: '',
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.profile ?? '').trim()) {
        issues.push({
          code: 'SHOT_BREAKDOWN_EMPTY',
          message: '还没有分镜清单：连上原文并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'extract', label: '拆解镜头', capability: 'text.chat' }],
  };
}


/**
 * 镜头提示词组装节点。
 *
 * 输入是三样：镜头结构（AI 拆镜节点）、角色档案（角色拆解节点）、
 * 环境档案（环境拆解节点）。档案端口可接多条 ——
 * 一镜里可能有多个角色，也可能有多个地点。
 *
 * 跑一次（text.chat）把三样合成一段出片提示词，回填到「组装结果」。
 * 它是「内容节点」：结果写在节点里，不跑也能直连下游出片节点的提示词端口。
 */
function shotPromptNode(): NodeDefinition<ShotPromptNodeData> {
  return {
    type: 'shot_prompt', typeVersion: 1, product: '一段出片提示词：把镜头清单和角色 / 环境档案合成一条', title: '镜头提示词', category: 'shot',
    inputs: [
      { key: 'shots', label: '镜头结构', dataType: 'text', role: 'prompt' },
      { key: 'profiles', label: '角色 / 环境档案', dataType: 'text', role: 'prompt', multi: true },
    ],
    outputs: [
      { key: 'prompt', label: '出片提示词', dataType: 'text', role: 'prompt' },
      // 负向约束单独出一个端口：出片节点的负向也是端口，
      // 两边对得上就不用手抄一遍。
      { key: 'negative', label: '负向约束', dataType: 'text', role: 'negative' },
    ],
    fields: [
      {
        key: 'shotIndex', label: '第几个镜头', type: 'number', min: 0, step: 1,
        help: '从 1 起；填 0 表示整集全出，每镜一段',
      },
      { key: 'prompt', label: '补充要求', type: 'textarea', placeholder: '风格倾向、模型偏好等；留空则只按规范组装' },
      { key: 'output', label: '组装结果', type: 'textarea', placeholder: '运行后回填；也可以手写' },
      { key: 'negative', label: '负向约束', type: 'textarea', placeholder: '运行后回填' },
    ],
    createDefaults: () => ({
      shotIndex: 0, prompt: '', output: '', negative: '',
      providerId: '', model: '',
    }),
    validate: (node) => {
      const issues: Issue[] = [];
      if (!String(node.data.output ?? '').trim()) {
        issues.push({
          code: 'SHOT_PROMPT_EMPTY',
          message: '还没有组装结果：连上镜头结构与档案并运行一次，或直接手写',
          severity: 'warning',
        });
      }
      return issues;
    },
    actions: [{ key: 'assemble', label: '组装提示词', capability: 'text.chat' }],
  };
}

export {
  scriptNode, characterProfileNode, chapterScriptNode, locationProfileNode, locationVariantNode,
  shotBreakdownNode, shotPromptNode,
};
