import {useState} from 'react'
import {Link} from 'react-router-dom'
import ArticleCard from '../components/ArticleCard'
import {useBookmarks} from '../lib/bookmarks'
export default function Bookmarks(){const {items,toggle}=useBookmarks();const [error,setError]=useState('');return <div className="editorial-shell"><header className="directory-heading"><h1>Saved articles</h1><p>Bookmarks are stored in this browser, not your account.</p></header>{error&&<p role="alert" className="state-panel">{error}</p>}{!items.length?<div className="state-panel">Nothing saved yet. <Link to="/search">Explore stories →</Link></div>:<div className="editorial-grid">{items.map(a=><div key={a.slug}><ArticleCard article={a}/><button className="btn btn-ghost mt-3" onClick={()=>{try{toggle(a);setError('')}catch(e){setError(e.message)}}}>Remove bookmark</button></div>)}</div>}</div>}
