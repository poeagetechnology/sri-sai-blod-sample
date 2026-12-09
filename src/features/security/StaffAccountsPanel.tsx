import React, { useState } from 'react'
import { UserPlus, Users, CheckCircle2, AlertTriangle, Phone, Mail, User } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { authService } from '@/services/authService'
import { storage } from '@/lib/storage'
import { ACCESS_CATEGORY_OPTIONS, getAccessCategoryLabel } from '@/lib/rbac'
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { StaffUser, UserRole } from '@/types'

interface FormState {
  fullName: string
  phone: string
  email: string
  role: UserRole
  title: string
  password: string
  confirmPassword: string
}

const EMPTY_FORM: FormState = {
  fullName: '',
  phone: '',
  email: '',
  role: 'employee',
  title: '',
  password: '',
  confirmPassword: '',
}

export const StaffAccountsPanel: React.FC = () => {
  const { currentUser } = useAuth()
  const [staff, setStaff] = useState<StaffUser[]>(() => storage.getUsers())
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (banner) setBanner(null)
  }

  const selectedRole = ACCESS_CATEGORY_OPTIONS.find((o) => o.role === form.role)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (form.password !== form.confirmPassword) {
      setBanner({ type: 'error', text: 'Password and Confirm Password do not match.' })
      return
    }

    const result = authService.createStaffAccount(
      {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        role: form.role,
        title: form.title.trim() || undefined,
        password: form.password,
      },
      currentUser
    )

    if (!result.success || !result.user) {
      setBanner({ type: 'error', text: result.error || 'Unable to create staff account.' })
      return
    }

    setStaff(storage.getUsers())
    setForm(EMPTY_FORM)
    setBanner({
      type: 'success',
      text: `Account created for ${result.user.name} (${result.user.email}) as ${getAccessCategoryLabel(result.user.role)}.`,
    })
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Add Staff form */}
      <Card className="lg:col-span-5">
        <CardHeader className="py-3.5 bg-slate-50 border-b border-slate-100">
          <CardTitle className="text-sm flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-teal-700" />
            <span>Add Staff Account</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={handleSubmit} className="space-y-4 text-xs" noValidate>
            {banner && (
              <div
                role="alert"
                className={`p-3 rounded-xl border flex items-start gap-2 ${
                  banner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {banner.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span className="font-medium">{banner.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="staff-add-name"
                label="Full Name"
                icon={<User className="w-4 h-4" />}
                value={form.fullName}
                onChange={(e) => update('fullName', e.target.value)}
                placeholder="e.g. Karthik R."
                required
              />
              <Input
                id="staff-add-phone"
                label="Mobile Number"
                icon={<Phone className="w-4 h-4" />}
                inputMode="numeric"
                maxLength={10}
                value={form.phone}
                onChange={(e) => update('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="10-digit mobile"
                required
              />
            </div>

            <Input
              id="staff-add-email"
              label="Work Email Address"
              type="email"
              icon={<Mail className="w-4 h-4" />}
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              placeholder="name@srisaisakthilab.com"
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="staff-add-role" className="text-xs font-semibold text-slate-700">
                  Access Category <span className="text-rose-500">*</span>
                </label>
                <select
                  id="staff-add-role"
                  value={form.role}
                  onChange={(e) => update('role', e.target.value as UserRole)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
                >
                  {ACCESS_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.role} value={opt.role}>
                      {opt.category}
                    </option>
                  ))}
                </select>
              </div>
              <Input
                id="staff-add-title"
                label="Designation (Optional)"
                value={form.title}
                onChange={(e) => update('title', e.target.value)}
                placeholder={selectedRole?.defaultTitle || ''}
              />
            </div>

            {selectedRole && (
              <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
                {selectedRole.description}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="staff-add-password"
                label="Create Password"
                type="password"
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                placeholder="Min 6 characters"
                required
              />
              <Input
                id="staff-add-confirm"
                label="Confirm Password"
                type="password"
                autoComplete="new-password"
                value={form.confirmPassword}
                onChange={(e) => update('confirmPassword', e.target.value)}
                placeholder="Re-enter password"
                required
              />
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                icon={<UserPlus className="w-3.5 h-3.5" />}
              >
                Create Staff Account
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Staff list */}
      <Card className="lg:col-span-7">
        <CardHeader className="py-3.5 border-b border-slate-100">
          <CardTitle className="text-sm flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-700" />
            <span>Staff Accounts ({staff.length})</span>
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Name & Designation</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-8 text-center text-slate-400">
                    No staff accounts yet.
                  </td>
                </tr>
              ) : (
                staff.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {member.name}
                        {member.id === currentUser.id && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                            You
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">{member.title}</p>
                    </td>
                    <td className="px-4 py-3 text-[11px]">
                      <p className="font-mono text-slate-700">{member.email}</p>
                      <p className="font-mono text-slate-500">{member.phone}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={member.role === 'admin' ? 'emerald' : 'teal'} size="sm">
                        {getAccessCategoryLabel(member.role)}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
