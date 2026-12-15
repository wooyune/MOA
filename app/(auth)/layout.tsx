// 로그인·가입 화면 틀: 헤더와 하단 탭 없이 가운데 정렬
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 py-10">{children}</main>;
}
