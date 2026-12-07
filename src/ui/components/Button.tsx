import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }

export function PrimaryButton({ className = '', type = 'button', ...props }: Props) {
  return <button type={type} className={`primary-button ${className}`} {...props}/>
}
export const Button = forwardRef<HTMLButtonElement, Props>(function Button({ className = '', type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={`button ${className}`} {...props}/>
})
export function Pill({ className = '', type = 'button', ...props }: Props) {
  return <button type={type} className={`pill ${className}`} {...props}/>
}
