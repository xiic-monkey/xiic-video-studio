import { DUB_ENHANCEMENT_OPTIONS, DUB_TARGET_LANGUAGES } from '../../domain/providers/catalog';
import { modeLabel, outputAssetId, statusOf, summarizeNode } from '../summary';
import { useAssetUrl } from '../useAssetUrl';
import { Meta, ArtifactBody, type BodyProps } from './shared';


export function TextBody({ node }: BodyProps) {
  return (
    <div className="flow-body">
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[modeLabel(node.data.mode)]} />
    </div>
  );
}


export function ImageBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <img className="flow-media flow-media-image" src={url} alt="" draggable={false} />
        : <div className="flow-media flow-media-empty"><span>暂无图片</span></div>}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[
        String(node.data.size ?? ''),
        `${Number(node.data.count ?? 1)} 张候选`,
        run?.status === 'running' ? `${statusOf(run).label}…` : undefined,
      ]} />
    </div>
  );
}


export function VideoBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
        : <div className="flow-media flow-media-empty"><span>暂无视频</span></div>}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[
        modeLabel(node.data.mode),
        // 档位不是模式，但同样决定这一条片子是什么身份，一并显示。
        modeLabel(node.data.tier ?? 'final'),
        `${Number(node.data.duration ?? 0)}s`,
        String(node.data.resolution ?? ''),
        String(node.data.aspectRatio ?? ''),
      ]} />
    </div>
  );
}


/**
 * 画质增强节点：视频进视频出。
 *
 * 卡片上最该看见的是「目标规格」和「这是处理结果不是新生成」，
 * 所以不放提示词那套摘要，直接摆规格。
 */
export function UpscaleBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  return (
    <div className="flow-body">
      {url
        ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
        : <div className="flow-media flow-media-empty"><span>待增强</span></div>}
      <Meta items={[
        `目标 ${String(node.data.resolution ?? '')}`,
        node.data.fps ? `${Number(node.data.fps)}fps` : undefined,
        String(node.data.note ?? ''),
      ]} />
    </div>
  );
}


/**
 * 视频翻配节点：视频进视频出。
 *
 * 卡片上最该看见的是「翻成哪种语言」和「背景音压到哪一档」，
 * 所以不放提示词那套摘要，直接摆这两项。
 */
export function DubBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  const language = DUB_TARGET_LANGUAGES.find((option) => option.value === String(node.data.targetLanguage ?? ''));
  const enhancement = DUB_ENHANCEMENT_OPTIONS.find((option) => option.value === String(node.data.dialogueEnhancement ?? ''));
  return (
    <div className="flow-body">
      {url
        ? <video className="flow-media" src={url} muted playsInline preload="metadata" />
        : <div className="flow-media flow-media-empty"><span>待翻配</span></div>}
      <Meta items={[
        language?.label ?? String(node.data.targetLanguage ?? ''),
        enhancement?.label ?? String(node.data.dialogueEnhancement ?? ''),
      ]} />
    </div>
  );
}


export function AudioBody({ node, run }: BodyProps) {
  const url = useAssetUrl(outputAssetId(run));
  const text = String(node.data.text ?? '');
  const bars = Array.from({ length: 28 }, (_, index) => {
    const code = text.charCodeAt(index % Math.max(text.length, 1)) || 58;
    return 18 + (code % 62);
  });
  return (
    <div className="flow-body">
      {url
        ? <audio className="flow-audio nodrag" src={url} controls preload="metadata" />
        : (
          // 这不是真实音频波形：没有产物时按文本字符码生成的示意条。
          // 标注清楚，免得被当成真实波形读。
          <div className="flow-wave">
            {bars.map((height, index) => <i key={index} style={{ height: `${height}%` }} />)}
            <span className="flow-wave-note">示意</span>
          </div>
        )}
      <p className="flow-quote">{summarizeNode(node)}</p>
      <Meta items={[String(node.data.voice ?? ''), String(node.data.format ?? '').toUpperCase()]} />
    </div>
  );
}


/** 局部重绘：产物缩略图 + 蒙版是否就绪。 */
export function InpaintBody({ node, run }: BodyProps) {
  const maskAssetId = String(node.data.maskAssetId ?? '').trim();
  return (
    <ArtifactBody
      node={node}
      run={run}
      emptyText="暂无重绘结果"
      meta={[maskAssetId ? '蒙版已就绪' : '未绘制蒙版']}
    />
  );
}
