import React, { useMemo, useRef, useState } from 'react';
import { Icon } from './ui.jsx';
import { fmtBytes } from '../lib/format.js';

/** 文件选择 + 拖拽上传；relPaths 会保留目录结构供后端还原站点 */
export default function UploadField({ files, onChange, disabled }) {
  const fileRef = useRef(null);
  const dirRef = useRef(null);
  const [drag, setDrag] = useState(false);

  const merge = (incoming) => {
    const map = new Map(files.map((f) => [f.rel, f]));
    for (const f of incoming) map.set(f.rel, f);
    onChange([...map.values()]);
  };

  const addFrom = (list, stripRoot) => {
    let items = [...list].map((f) => ({
      rel: (f.webkitRelativePath || f.name).replace(/\\/g, '/'),
      file: f,
      size: f.size,
    }));
    if (stripRoot) {
      // 选择文件夹时去掉最外层目录名，让 index.html 落在站点根目录
      items = items.map((it) => {
        const i = it.rel.indexOf('/');
        return i > 0 ? { ...it, rel: it.rel.slice(i + 1) } : it;
      });
    }
    merge(items);
  };

  const total = useMemo(() => files.reduce((sum, f) => sum + (f.size || 0), 0), [files]);
  const hasEntry = files.some((f) => f.rel === 'index.html');

  return (
    <div className="upload">
      <div
        className={`dropzone${drag ? ' drag' : ''}${disabled ? ' disabled' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (!disabled && e.dataTransfer.files?.length) addFrom(e.dataTransfer.files, false);
        }}
        onClick={() => !disabled && fileRef.current?.click()}
      >
        <Icon name="upload" size={22} />
        <strong>拖拽文件到此，或点击选择</strong>
        <span>支持 .html / .css / .js / 图片等静态资源，单个 ≤ 32MB</span>
        <span className="dropzone-note">
          项目含子目录（如 assets/）时请点「选择文件夹」上传，普通多选无法携带目录信息，会平铺到站点根目录
        </span>
        <div className="dropzone-actions">
          <button
            type="button"
            className="btn xs ghost"
            onClick={(e) => {
              e.stopPropagation();
              dirRef.current?.click();
            }}
            disabled={disabled}
          >
            <Icon name="folder" size={14} />
            选择文件夹
          </button>
        </div>
      </div>

      <input
        ref={fileRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          addFrom(e.target.files, false);
          e.target.value = '';
        }}
      />
      <input
        ref={dirRef}
        type="file"
        hidden
        webkitdirectory=""
        directory=""
        onChange={(e) => {
          addFrom(e.target.files, true);
          e.target.value = '';
        }}
      />

      {files.length > 0 && (
        <div className="filelist">
          <div className="filelist-head">
            <span>
              待上传 <b>{files.length}</b> 个文件 · {fmtBytes(total)}
            </span>
            <button type="button" className="btn xs ghost" onClick={() => onChange([])} disabled={disabled}>
              清空
            </button>
          </div>
          {!hasEntry && (
            <p className="hint warn">
              <Icon name="alert" size={13} /> 未检测到根目录 index.html，系统将自动选取层级最浅的 .html 作为入口
            </p>
          )}
          <ul>
            {files.slice(0, 60).map((f) => (
              <li key={f.rel}>
                <Icon name="file" size={13} />
                <span className="rel" title={f.rel}>
                  {f.rel}
                </span>
                <span className="sz">{fmtBytes(f.size)}</span>
                <button
                  type="button"
                  className="icon-btn xs"
                  onClick={() => onChange(files.filter((x) => x.rel !== f.rel))}
                  disabled={disabled}
                  title="移除"
                >
                  <Icon name="x" size={13} />
                </button>
              </li>
            ))}
          </ul>
          {files.length > 60 && <p className="hint">仅显示前 60 个文件，其余照常上传</p>}
        </div>
      )}
    </div>
  );
}
