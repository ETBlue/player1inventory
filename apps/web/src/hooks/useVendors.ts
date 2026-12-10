import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createVendor,
  deleteVendor,
  getItemCountByVendor,
  getVendors,
  updateVendor,
} from '@/db/operations'
import {
  GetVendorsDocument,
  useCreateVendorMutation,
  useDeleteVendorMutation,
  useGetVendorsQuery,
  useItemCountByVendorQuery,
  useUpdateVendorMutation,
} from '@/generated/graphql'
import { namesVar, withNewNames } from '@/lib/catalogNameInput'
import { descriptionVar } from '@/lib/descriptionInput'
import { deserializeVendor } from '@/lib/deserialization'
import { linksVar } from '@/lib/linkInput'
import { type LocalizedNames, mirrorName, type Vendor } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useCloudLocationId } from './useCloudLocationId'
import { useDataMode } from './useDataMode'

export function useVendors() {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['vendors'],
    queryFn: getVendors,
    enabled: !isCloud,
  })

  // `cache-and-network` — Apollo's default `cache-first` never refreshes the
  // IndexedDB snapshot the cloud cache is restored from. See the comment on
  // `useItems` in `hooks/useItems.ts` and
  // `docs/global/bugs/2026-09-22-bug-cloud-queries-cache-first.md`.
  const cloud = useGetVendorsQuery({
    skip: !isCloud,
    fetchPolicy: 'cache-and-network',
  })

  if (isCloud) {
    return {
      data: cloud.data?.vendors.map((v) =>
        deserializeVendor(v as Record<string, unknown>),
      ),
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}

export function useCreateVendor() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()
  const { activeLocationId } = useActiveLocation()
  // Resolved at CALL time, not render time. `createVendor(locationId:)` is
  // `ID!` since PR 3b Task 4. The server asks a location role there (`viewer`
  // since households H5; it writes the `Cart` row only for `participant` or
  // higher). On a fresh cloud session
  // the render-time active id is still the `'local'` sentinel: the mutation
  // would be refused with FORBIDDEN and the vendor would never be created.
  // See `useCloudLocationId`.
  const resolveCloudLocationId = useCloudLocationId()

  const localMutation = useMutation({
    mutationFn: (name: string | LocalizedNames) =>
      createVendor(name, activeLocationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
      queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })

  const [cloudCreate, { loading: cloudCreateLoading }] =
    useCreateVendorMutation({
      // `AllCarts` as well as `GetVendors`: the server pre-creates this
      // vendor's cart at `locationId`, and the shopping index reads that list.
      refetchQueries: [{ query: GetVendorsDocument }, 'AllCarts'],
    })

  // In a household with no location (households H5 task F.7) the resolver
  // gives `undefined`, and no `locationId` is sent: the server then writes
  // the vendor with no cart. Before the review of F.7 the `'local'` sentinel
  // was sent here, and even the owner got FORBIDDEN.
  //
  // `nameOrNames`: a names map (the web's create paths, catalog names PR 5)
  // or one old name (only tests still pass one). A map is sent as `names`,
  // with `mirrorName(map)` as the `name` GraphQL still requires; the server
  // ignores `name` then.
  const cloudMutate = async (nameOrNames: string | LocalizedNames) => {
    const locationId = await resolveCloudLocationId()
    const nameVars =
      typeof nameOrNames === 'string'
        ? { name: nameOrNames }
        : { name: mirrorName(nameOrNames), ...namesVar(nameOrNames) }
    return cloudCreate({
      variables:
        locationId === undefined ? nameVars : { ...nameVars, locationId },
    })
  }

  if (mode === 'cloud') {
    return {
      mutate: (
        name: string | LocalizedNames,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudMutate(name).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      // The names pairs as a map, the same `Vendor` the local branch gives
      mutateAsync: (name: string | LocalizedNames) =>
        cloudMutate(name).then((r) =>
          r.data?.createVendor
            ? deserializeVendor(r.data.createVendor as Record<string, unknown>)
            : undefined,
        ),
      isPending: cloudCreateLoading,
    }
  }

  return localMutation
}

// The update without its names map. A map arrives only through `newNames`
// (see lib/catalogNameInput.ts for why).
type VendorUpdateVars = {
  id: string
  updates: Partial<Omit<Vendor, 'id' | 'names'>>
  newNames?: LocalizedNames
}

export function useUpdateVendor() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: ({ id, updates, newNames }: VendorUpdateVars) =>
      updateVendor(id, withNewNames(updates, newNames)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
    },
  })

  const [cloudUpdate, { loading: cloudUpdateLoading }] =
    useUpdateVendorMutation({
      refetchQueries: [{ query: GetVendorsDocument }],
    })

  if (mode === 'cloud') {
    const toVars = ({ id, updates, newNames }: VendorUpdateVars) => ({
      id,
      ...(updates.name !== undefined && { name: updates.name }),
      ...namesVar(newNames),
      ...descriptionVar(updates),
      // Only when the update names a list (catalog templates plan PR L2)
      ...linksVar(updates),
    })
    return {
      mutate: (
        vars: VendorUpdateVars,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudUpdate({ variables: toVars(vars) }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (vars: VendorUpdateVars) =>
        cloudUpdate({ variables: toVars(vars) }).then((r) =>
          r.data?.updateVendor
            ? deserializeVendor(r.data.updateVendor as Record<string, unknown>)
            : undefined,
        ),
      isPending: cloudUpdateLoading,
    }
  }

  return localMutation
}

export function useDeleteVendor() {
  const queryClient = useQueryClient()
  const { mode } = useDataMode()

  const localMutation = useMutation({
    mutationFn: deleteVendor,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
      queryClient.invalidateQueries({ queryKey: ['items'] })
    },
  })

  const [cloudDelete, { loading: cloudDeleteLoading }] =
    useDeleteVendorMutation({
      refetchQueries: [{ query: GetVendorsDocument }],
    })

  if (mode === 'cloud') {
    return {
      mutate: (
        id: string,
        options?: { onSuccess?: () => void; onError?: (err: unknown) => void },
      ) =>
        cloudDelete({ variables: { id } }).then(
          () => options?.onSuccess?.(),
          (err) => {
            options?.onError?.(err)
          },
        ),
      mutateAsync: (id: string) =>
        cloudDelete({ variables: { id } }).then((r) => r.data?.deleteVendor),
      isPending: cloudDeleteLoading,
    }
  }

  return localMutation
}

export function useItemCountByVendor(vendorId: string) {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'

  const local = useQuery({
    queryKey: ['items', 'countByVendor', vendorId],
    queryFn: () => getItemCountByVendor(vendorId),
    enabled: !!vendorId && !isCloud,
  })

  const cloud = useItemCountByVendorQuery({
    variables: { vendorId },
    fetchPolicy: 'cache-and-network',
    skip: !isCloud || !vendorId,
  })

  if (isCloud) {
    return {
      data: cloud.data?.itemCountByVendor as number | undefined,
      // `&& !cloud.data` — with `cache-and-network` Apollo keeps
      // `loading: true` over cached data. Reporting that as loading puts a
      // spinner in front of a list the user can already read. See `useItems`.
      isLoading: cloud.loading && !cloud.data,
      // Offline the network leg fails on every mount while the cached data
      // is still good — an error only when there is nothing to show.
      isError: !!cloud.error && !cloud.data,
    }
  }

  return {
    data: local.data,
    isLoading: local.isPending ?? false,
    isError: local.isError,
  }
}
