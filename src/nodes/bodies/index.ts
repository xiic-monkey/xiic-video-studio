import type { ReactElement } from 'react';
import type { BodyProps } from './shared';
import { AudioBody, DubBody, ImageBody, InpaintBody, TextBody, UpscaleBody, VideoBody } from './media';
import {
  ChapterScriptBody, CharacterProfileBody, LocationProfileBody, LocationVariantBody, ScriptBody, ShotBreakdownBody, ShotPromptBody,
} from './story';
import {
  CharacterBody, CoverageBody, ExpressionBody, KeyframeBody, SceneBody, SceneCastBody, TurnaroundBody, VariantBody,
} from './visual';
import { GroupBody, NoteBody, SourceBody, TextSourceBody } from './utility';

export type NodeBody = (props: BodyProps) => ReactElement;

export const BODIES: Record<string, NodeBody> = {
  text: TextBody,
  image: ImageBody,
  video: VideoBody,
  upscale: UpscaleBody,
  dub: DubBody,
  audio: AudioBody,
  script: ScriptBody,
  chapter_script: ChapterScriptBody,
  note: NoteBody,
  group: GroupBody,
  character: CharacterBody,
  character_profile: CharacterProfileBody,
  location_profile: LocationProfileBody,
  location_variant: LocationVariantBody,
  shot_breakdown: ShotBreakdownBody,
  shot_prompt: ShotPromptBody,
  expression: ExpressionBody,
  variant: VariantBody,
  turnaround: TurnaroundBody,
  coverage: CoverageBody,
  scene: SceneBody,
  scene_cast: SceneCastBody,
  continuity: KeyframeBody,
  inpaint: InpaintBody,
  image_source: SourceBody,
  text_source: TextSourceBody,
  video_source: SourceBody,
  audio_source: SourceBody,
};
