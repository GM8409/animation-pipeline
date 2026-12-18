// 片段副栏：片段清单（类比素材面板）与进入片段后的「素材列表」。
//
// 两层：
// 1) 片段清单：一行一个片段（.item 同素材面板），底部「新建 / 删除」；
//    点一行进入该片段（同时切换时间轴当前段）。
// 2) 进入后：副栏变成该片段的素材列表，默认空；「导入」打开工程素材选择，
//    点一份原型 → 建一条 appear 实例，列表随之更新。
import { useEffect, useState } from 'react';
import type { Clip } from '../../../contract/schema/clip.ts';
import { camBlocksOf } from '../../../runtime/channels.ts';
import { sceneStore } from '../../scene-store.ts';
import { useInstanceEdit } from '../../app/hooks/useInstanceEdit.ts';
import { freshId } from '../../app/patch.ts';
import { protoCenter } from '../../app/proto-box.ts';
import { useClipList } from '../clip/useClipList.ts';
import type { AssetsProps } from './paint-side-model.ts';

const DEFAULT_RECT = { x: -960, y: -540, w: 1920, h: 1080 } as const;

export interface PaintClipsProps {
  readonly state: AssetsProps['state'];
  readonly currentClipId: string | null;
  readonly enteredClipId: string | null;
  readonly onPickClip: (id: string | null) => void;
  readonly onEnterClip: (id: string) => void;
  readonly onExitClip: () => void;
  /** 片段素材列表里选中的实例（与画布选中框 / 实例属性面板同一条状态）。 */
  readonly selectedInstanceId: string | null;
  readonly onSelectInstance: (id: string) => void;
  readonly onClearInstance: () => void;
}

interface ClipAsset {
  readonly id: string;
  readonly proto: string;
}

/** 片段里已导入的素材：按 appear 块抽出实例 id 与原型名（一个实例一条）。 */
function assetsOf(clip: Clip): ClipAsset[] {
  const seen = new Set<string>();
  const out: ClipAsset[] = [];
  for (const behavior of clip.behaviors) {
    if (behavior.action !== 'appear') continue;
    if (seen.has(behavior.id)) continue;
    const proto = typeof behavior.params.proto === 'string' ? behavior.params.proto : '—';
    seen.add(behavior.id);
    out.push({ id: behavior.id, proto });
  }
  return out;
}

const durationLabel = (duration: number): string => `${Number(duration.toFixed(2))}s`;

export function PaintClips({
  state,
  currentClipId,
  enteredClipId,
  onPickClip,
  onEnterClip,
  onExitClip,
  selectedInstanceId,
  onSelectInstance,
  onClearInstance,
}: PaintClipsProps) {
  const clips = state.scene?.clips ?? [];
  const prototypes = state.scene?.prototypes ?? [];
  const entered = enteredClipId === null ? null : (clips.find((clip) => clip.id === enteredClipId) ?? null);
  const list = useClipList();
  const instances = useInstanceEdit();
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    setPicking(false);
  }, [entered?.id]);

  if (entered === null) {
    return (
      <>
        <h2>片段</h2>
        <div className="list" data-testid="paint-clips-list" data-count={clips.length}>
          {clips.map((clip) => {
            const active = clip.id === currentClipId;
            return (
              <div
                key={clip.id}
                className={active ? 'item on' : 'item'}
                data-testid={`clip-${clip.id}`}
                data-on={active ? '1' : '0'}
                role="button"
                tabIndex={0}
                title={`点击进入片段 ${clip.id}`}
                onClick={() => onEnterClip(clip.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') onEnterClip(clip.id);
                }}
              >
                <span className="dot" style={{ background: '#5b7fae' }} />
                {clip.id}
                <span className="tag">{durationLabel(clip.duration)}</span>
              </div>
            );
          })}
          {clips.length === 0 ? <p className="note">这个工程还没有片段</p> : null}
        </div>
        <div className="btns">
          <button
            type="button"
            data-testid="paint-clip-new"
            disabled={list.busy}
            title="新建片段（3s 空片段）"
            onClick={() => {
              void list.add().then((id) => {
                if (id !== null) onEnterClip(id);
              });
            }}
          >
            新建
          </button>
          <button
            type="button"
            data-testid="paint-clip-delete"
            disabled={list.busy || currentClipId === null || clips.length <= 1}
            title={clips.length <= 1 ? '至少留一个片段' : '删除当前片段'}
            onClick={() => {
              if (currentClipId === null) return;
              void list.remove(currentClipId).then((ok) => {
                if (!ok) return;
                const left = sceneStore.get().scene?.clips ?? [];
                onExitClip();
                onPickClip(left[0]?.id ?? null);
              });
            }}
          >
            删除
          </button>
        </div>
        {list.status === undefined ? null : (
          <p className="note" data-testid="paint-clip-status">
            {list.status}
          </p>
        )}
      </>
    );
  }

  const assets = assetsOf(entered);

  const importProto = async (kind: string): Promise<void> => {
    const scene = sceneStore.get().scene;
    const liveClip = scene?.clips.find((item) => item.id === entered.id) ?? entered;
    const newId = freshId(liveClip, kind);
    const proto = scene?.prototypes.find((item) => item.kind === kind);
    const rect = camBlocksOf(liveClip)[0]?.rect ?? DEFAULT_RECT;
    const center = proto === undefined ? { x: 0, y: 0 } : protoCenter(proto);
    const ok = await instances.create(entered.id, {
      id: newId,
      proto: kind,
      x: rect.x + rect.w / 2 - center.x,
      y: rect.y + rect.h / 2 - center.y,
      at: 0,
    });
    if (ok) {
      setPicking(false);
      onSelectInstance(newId);
    }
  };

  return (
    <>
      <div className="clip-crumbs">
        <button type="button" className="clip-back" data-testid="clip-back" title="返回片段列表" onClick={onExitClip}>
          ‹ 片段
        </button>
        <span className="clip-crumb-id">{entered.id}</span>
      </div>
      <h2>素材</h2>
      <div className="list" data-testid="clip-assets-list" data-count={assets.length}>
        {assets.map((asset) => {
          const active = asset.id === selectedInstanceId;
          return (
            <div
              key={asset.id}
              className={active ? 'item on' : 'item'}
              data-testid={`clip-asset-${asset.id}`}
              data-on={active ? '1' : '0'}
              role="button"
              tabIndex={0}
              title={`${asset.proto} · 实例 ${asset.id}（点击定位到它的行为块并展开实例属性）`}
              onClick={() => onSelectInstance(asset.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onSelectInstance(asset.id);
              }}
            >
              <span className="dot" style={{ background: '#8f7fc0' }} />
              {asset.proto}
              <span className="tag">#{asset.id}</span>
            </div>
          );
        })}
        {assets.length === 0 ? (
          <p className="note" data-testid="clip-assets-empty">
            这个片段还没有素材
          </p>
        ) : null}
      </div>
      <div className="btns">
        <button
          type="button"
          data-testid="clip-asset-import"
          disabled={instances.busy}
          title="从工程素材里导入一份到这个片段"
          onClick={() => setPicking((value) => !value)}
        >
          导入
        </button>
        <button
          type="button"
          data-testid="clip-asset-delete"
          disabled={instances.busy || selectedInstanceId === null}
          title={selectedInstanceId === null ? '先在列表里选一个素材' : `从片段移除 ${selectedInstanceId}（不删原件）`}
          onClick={() => {
            if (selectedInstanceId === null) return;
            void instances.remove(entered.id, selectedInstanceId).then((ok) => {
              if (ok) onClearInstance();
            });
          }}
        >
          删除
        </button>
      </div>
      {picking ? (
        <div className="clip-import" data-testid="clip-import-picker">
          <div className="layer-head">
            <span>从工程素材导入</span>
          </div>
          <div className="list">
            {prototypes.length === 0 ? (
              <p className="note">工程里还没有素材，请到绘画台新建</p>
            ) : (
              prototypes.map((proto) => (
                <div
                  key={proto.kind}
                  className="item"
                  data-testid={`clip-import-${proto.kind}`}
                  role="button"
                  tabIndex={0}
                  title={`导入 ${proto.kind} 到片段 ${entered.id}`}
                  onClick={() => {
                    void importProto(proto.kind);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void importProto(proto.kind);
                  }}
                >
                  <span className="dot" style={{ background: proto.engine === 'fig' ? '#5b7fae' : '#8f7fc0' }} />
                  {proto.kind}
                  <span className="tag">＋</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
      {instances.status === undefined ? null : (
        <p className="note" data-testid="clip-asset-status">
          {instances.status}
        </p>
      )}
    </>
  );
}