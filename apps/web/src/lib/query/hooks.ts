import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  changePassword,
  createArticle,
  deleteArticle,
  forgotPassword,
  getArticle,
  getArticles,
  getCategories,
  getIdempotencyToken,
  getMetrics,
  getMyArticles,
  getNotices,
  getOperationLogs,
  getProfile,
  login,
  logout,
  register,
  resetPassword,
  sendVerificationCode,
  updateArticle,
  uploadImage,
  type WebArticleCreateRequest,
  type WebArticleUpdateRequest,
  type WebChangePasswordRequest,
  type WebRegisterRequest,
  type WebResetPasswordRequest,
  type WebSendVerificationCodeRequest,
} from "@/lib/api";
import { queryKeys } from "./keys";

export function useProfile(enabled = true) {
  return useQuery({
    queryKey: queryKeys.profile,
    queryFn: getProfile,
    enabled,
    staleTime: 60_000,
  });
}

export function useMetrics(enabled = true) {
  return useQuery({
    queryKey: queryKeys.metrics,
    queryFn: getMetrics,
    enabled,
    staleTime: 30_000,
  });
}

export function useNotices(enabled = true) {
  return useQuery({
    queryKey: queryKeys.notices,
    queryFn: getNotices,
    enabled,
    staleTime: 30_000,
  });
}

export function useOperationLogs(enabled = true) {
  return useQuery({
    queryKey: queryKeys.operationLogs,
    queryFn: getOperationLogs,
    enabled,
    staleTime: 30_000,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: queryKeys.categories,
    queryFn: getCategories,
    staleTime: 5 * 60_000,
  });
}

export function useArticles(params: {
  categoryId?: number;
  currentPage: number;
  pageSize: number;
  keyword?: string;
}) {
  return useQuery({
    queryKey: queryKeys.articles(params),
    queryFn: () =>
      getArticles(params.categoryId, params.currentPage, params.pageSize, params.keyword),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useArticle(slug: string) {
  return useQuery({
    queryKey: queryKeys.article(slug),
    queryFn: () => getArticle(slug),
    enabled: Boolean(slug),
    staleTime: 60_000,
  });
}

export function useMyArticles(currentPage: number, pageSize = 20, enabled = true) {
  return useQuery({
    queryKey: queryKeys.myArticles({ currentPage, pageSize }),
    queryFn: () => getMyArticles(currentPage, pageSize),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
}

/** Fetched when the write form opens; refetch after a failed submit, because a failed attempt may have spent it. */
export function useIdempotencyToken(enabled = true) {
  return useQuery({
    queryKey: ["idempotency-token"],
    queryFn: getIdempotencyToken,
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
}

export function useCreateArticle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { data: WebArticleCreateRequest; idempotencyToken: string }) =>
      createArticle(input.data, input.idempotencyToken),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["articles"] });
    },
  });
}

export function useUpdateArticle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: number; data: WebArticleUpdateRequest }) =>
      updateArticle(input.id, input.data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["articles"] });
    },
  });
}

export function useDeleteArticle() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteArticle(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["articles"] });
    },
  });
}

export function useUploadImage() {
  return useMutation({
    mutationFn: (file: File) => uploadImage(file),
  });
}

export function useLoginMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ username, password }: { username: string; password: string }) =>
      login(username, password),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.operationLogs });
    },
  });
}

export function useRegisterMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: WebRegisterRequest) => register(data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
    },
  });
}

export function useLogoutMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSettled: () => {
      queryClient.removeQueries({ queryKey: queryKeys.profile });
      queryClient.removeQueries({ queryKey: ["articles", "mine"] });
      queryClient.removeQueries({ queryKey: queryKeys.operationLogs });
    },
  });
}

export function useChangePasswordMutation() {
  return useMutation({
    mutationFn: (data: WebChangePasswordRequest) => changePassword(data),
  });
}

export function useSendVerificationCodeMutation() {
  return useMutation({
    mutationFn: (data: WebSendVerificationCodeRequest) => sendVerificationCode(data),
  });
}

export function useForgotPasswordMutation() {
  return useMutation({
    mutationFn: (email: string) => forgotPassword(email),
  });
}

export function useResetPasswordMutation() {
  return useMutation({
    mutationFn: (data: WebResetPasswordRequest) => resetPassword(data),
  });
}
