import { useEffect, useRef, useState } from 'react'
import { createRequestCache } from './requestCache'
const request = createRequestCache()
function listUrl(options) {
  const params = new URLSearchParams({view:'summary'})
  for (const [k,v] of Object.entries(options)) if (v !== undefined && v !== '' && v !== null) params.set(k,String(v))
  return `/api/content?${params}`
}
export const fetchContent = (options = {}) => request(listUrl(options))
export const fetchContentBySlug = slug => request(`/api/content/${encodeURIComponent(slug)}`)
function useRequest(url) {
  const [state,setState] = useState({url:null, data:null,loading:true,error:null})
  const [revision,setRevision] = useState(0)
  const last = useRef({url:null, revision:0})
  useEffect(() => {
    if (!url) return
    const force = last.current.url === url && last.current.revision !== revision
    last.current = {url, revision}
    let active = true
    setState({url,data:null,loading:true,error:null})
    request(url,{force}).then(data => active && setState({url,data,loading:false,error:null}),error => active && setState({url,data:null,loading:false,error}))
    return () => {active=false}
  },[url,revision])
  return {...(url ? state.url === url ? state : {data:null,loading:true,error:null} : {data:null,loading:false,error:null}),retry:()=>setRevision(v=>v+1)}
}
export function useContentList({category,featured,limit=24,page=1,q,filter,sort}={}) {
  const {data,...state} = useRequest(listUrl({category,featured,limit,page,q,filter,sort}))
  return {items:data?.items || [],total:data?.total || 0,pages:data?.pages || 0,...state}
}
export function useContentBySlug(slug) {
  const {data,...state}=useRequest(slug ? `/api/content/${encodeURIComponent(slug)}` : null)
  return {item:data,...state}
}
