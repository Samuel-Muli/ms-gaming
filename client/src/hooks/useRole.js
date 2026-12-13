import { createContext, useContext } from 'react'

export const RoleContext = createContext(null)
export function useRole() {
  return useContext(RoleContext)
}

export function getRoleBadgeClass(role) {
  return ['superadmin', 'admin', 'moderator'].includes(role) ? 'badge-' + role : 'badge-user'
}

export function getRoleLabel(role) {
  return (
    { superadmin: 'Super Admin', admin: 'Admin', moderator: 'Moderator', user: 'Member' }[role] || 'Member'
  )
}
