import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  ListRenderItem,
} from "react-native";
import {
  AuthUser,
  getUsersApi,
  createUserApi,
  updateUserRoleApi,
  deleteUserApi,
  updateUserConfigApi,
} from "../services/api";

type Props = {
  navigation: any;
};

export default function AdminUsersScreen({ navigation }: Props) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"driver" | "admin">("driver");

  const loadUsers = async () => {
    try {
      setLoading(true);
      const data = await getUsersApi();
      console.log("DEBUG loadUsers data:", data);
      // Filtrar por seguridad cualquier cosa rara
      const clean = (data || []).filter(
        (u) => u && typeof u.name === "string" && typeof u.user_code === "string"
      );
      setUsers(clean);
    } catch (err: any) {
      console.error("Error cargando usuarios:", err);
      Alert.alert(
        "Error",
        err?.message || "No se pudieron cargar los usuarios."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleCreateUser = async () => {
    if (!newCode || !newName || !newPassword) {
      Alert.alert("Campos incompletos", "Llena todos los datos del usuario.");
      return;
    }

    try {
      setCreating(true);
      await createUserApi({
        user_code: newCode,
        name: newName,
        password: newPassword,
        role: newRole,
      });

      setNewCode("");
      setNewName("");
      setNewPassword("");
      setNewRole("driver");

      await loadUsers();
    } catch (err: any) {
      console.error("Error creando usuario:", err);
      Alert.alert("Error", err?.message || "No se pudo crear el usuario.");
    } finally {
      setCreating(false);
    }
  };
  const handleChangeOverspeed = async (user?: AuthUser) => {
    if (!user) return;

    // Valor actual o default
    const current = user.overspeed_limit_kmh ?? 100;

    // En React Native no hay Alert.prompt nativo, solo existe en iOS.
    // Por eso Alert.prompt? -> solo se ejecuta donde sí existe.
    Alert.prompt?.(
      "Límite de velocidad",
      `Límite actual para ${user.name}: ${current} km/h\n\nEscribe un nuevo valor:`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Guardar",
          onPress: async (value?: string) => {   
            const newVal = Number(value);

            if (isNaN(newVal) || newVal <= 0) {
              Alert.alert("Valor no válido", "Ingresa un número mayor que 0.");
              return;
            }

            try {
              await updateUserConfigApi(user.id, {
                overspeed_limit_kmh: newVal,
              });
              await loadUsers();
            } catch (err: any) {
              console.error("Error cambiando límite:", err);
              Alert.alert(
                "Error",
                err?.message || "No se pudo actualizar el límite."
              );
            }
          },
        },
      ],
      "plain-text",
      String(current)
    );
  };


  const handleToggleRole = async (user?: AuthUser) => {
    if (!user) {
      console.log("DEBUG handleToggleRole: user es undefined");
      return;
    }

    const newRole = user.role === "admin" ? "driver" : "admin";
    try {
      await updateUserRoleApi(user.id, newRole);
      await loadUsers();
    } catch (err: any) {
      console.error("Error actualizando rol:", err);
      Alert.alert("Error", "No se pudo actualizar el rol del usuario.");
    }
  };

  const handleDeleteUser = async (user?: AuthUser) => {
    if (!user) {
      console.log("DEBUG handleDeleteUser: user es undefined");
      return;
    }

    if (user.user_code === "ADMIN") {
      Alert.alert(
        "No permitido",
        "No puedes eliminar el administrador principal."
      );
      return;
    }

    Alert.alert(
      "Eliminar usuario",
      `¿Seguro que quieres eliminar a ${user.name}?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteUserApi(user.id);
              await loadUsers();
            } catch (err: any) {
              console.error("Error eliminando usuario:", err);
              Alert.alert("Error", "No se pudo eliminar el usuario.");
            }
          },
        },
      ]
    );
  };

  const renderUserItem: ListRenderItem<AuthUser> = ({ item }) => {
    if (!item) {
      console.log("DEBUG renderUserItem: item es undefined");
      return null;
    }

    const isAdmin = item.role === "admin";
    const overspeed = item.overspeed_limit_kmh ?? 100;

    return (
      <View style={styles.userCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.userName}>{item.name}</Text>
          <Text style={styles.userCode}>ID: {item.user_code}</Text>
          <Text style={styles.userRole}>
            Rol:{" "}
            <Text style={{ color: isAdmin ? "#f97316" : "#38bdf8" }}>
              {isAdmin ? "Admin" : "Chofer"}
            </Text>
          </Text>

          {/* 👇 Nuevo bloque: límite de velocidad */}
          <Text style={styles.userRole}>
            Límite velocidad:{" "}
            <Text style={{ color: "#38bdf8" }}>{overspeed} km/h</Text>
          </Text>
        </View>

        <View style={styles.userActions}>
          <TouchableOpacity
            style={[
              styles.roleButton,
              { backgroundColor: isAdmin ? "#0f172a" : "#1d4ed8" },
            ]}
            onPress={() => handleToggleRole(item)}
          >
            <Text style={styles.roleButtonText}>
              {isAdmin ? "Pasar a chofer" : "Pasar a admin"}
            </Text>
          </TouchableOpacity>

          {/* 👇 Botón para cambiar límite */}
          <TouchableOpacity
            style={[styles.roleButton, { marginTop: 4 }]}
            onPress={() => handleChangeOverspeed(item)}
          >
            <Text style={styles.roleButtonText}>Cambiar límite</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deleteButton}
            onPress={() => handleDeleteUser(item)}
          >
            <Text style={styles.deleteButtonText}>Eliminar</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };


  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>{"← Volver"}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Gestión de usuarios</Text>
        <View style={{ width: 60 }} />
      </View>

      {/* Formulario de creación */}
      <View style={styles.formCard}>
        <Text style={styles.sectionTitle}>Nuevo usuario</Text>

        <TextInput
          style={styles.input}
          placeholder="ID de usuario (user_code)"
          placeholderTextColor="#6b7280"
          value={newCode}
          onChangeText={setNewCode}
          autoCapitalize="characters"
        />
        <TextInput
          style={styles.input}
          placeholder="Nombre"
          placeholderTextColor="#6b7280"
          value={newName}
          onChangeText={setNewName}
        />
        <TextInput
          style={styles.input}
          placeholder="Contraseña"
          placeholderTextColor="#6b7280"
          secureTextEntry
          value={newPassword}
          onChangeText={setNewPassword}
        />

        <View style={styles.roleSelector}>
          <TouchableOpacity
            style={[
              styles.roleChip,
              newRole === "driver" && styles.roleChipActive,
            ]}
            onPress={() => setNewRole("driver")}
          >
            <Text
              style={[
                styles.roleChipText,
                newRole === "driver" && styles.roleChipTextActive,
              ]}
            >
              Chofer
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.roleChip,
              newRole === "admin" && styles.roleChipActive,
            ]}
            onPress={() => setNewRole("admin")}
          >
            <Text
              style={[
                styles.roleChipText,
                newRole === "admin" && styles.roleChipTextActive,
              ]}
            >
              Admin
            </Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.createButton}
          onPress={handleCreateUser}
          disabled={creating}
        >
          {creating ? (
            <ActivityIndicator color="#e5e7eb" />
          ) : (
            <Text style={styles.createButtonText}>Crear usuario</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Lista de usuarios */}
      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>Usuarios registrados</Text>
        <TouchableOpacity onPress={loadUsers}>
          <Text style={styles.refreshText}>Refrescar</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color="#38bdf8" style={{ marginTop: 16 }} />
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item, index) =>
            item?.id ? item.id.toString() : `user-${index}`
          }
          renderItem={renderUserItem}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No hay usuarios registrados.</Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#020617",
    paddingHorizontal: 16,
    paddingTop: 48,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    justifyContent: "space-between",
  },
  backText: {
    color: "#60a5fa",
    fontSize: 14,
  },
  headerTitle: {
    color: "#e5e7eb",
    fontSize: 18,
    fontWeight: "bold",
  },
  formCard: {
    backgroundColor: "#020617",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#1e293b",
    marginBottom: 16,
  },
  sectionTitle: {
    color: "#e5e7eb",
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
  },
  input: {
    backgroundColor: "#0f172a",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#e5e7eb",
    borderWidth: 1,
    borderColor: "#1e293b",
    marginBottom: 10,
    fontSize: 14,
  },
  roleSelector: {
    flexDirection: "row",
    marginTop: 4,
    marginBottom: 12,
    gap: 8,
  },
  roleChip: {
    flex: 1,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#1e293b",
    paddingVertical: 8,
    alignItems: "center",
    backgroundColor: "#020617",
  },
  roleChipActive: {
    backgroundColor: "#1d4ed8",
    borderColor: "#1d4ed8",
  },
  roleChipText: {
    color: "#9ca3af",
    fontSize: 13,
  },
  roleChipTextActive: {
    color: "#f9fafb",
    fontWeight: "600",
  },
  createButton: {
    marginTop: 4,
    backgroundColor: "#2563eb",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  createButtonText: {
    color: "#f9fafb",
    fontSize: 14,
    fontWeight: "600",
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  refreshText: {
    color: "#38bdf8",
    fontSize: 13,
  },
  userCard: {
    backgroundColor: "#020617",
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: "#1e293b",
    marginBottom: 10,
    flexDirection: "row",
    gap: 8,
  },
  userName: {
    color: "#e5e7eb",
    fontSize: 15,
    fontWeight: "600",
  },
  userCode: {
    color: "#9ca3af",
    fontSize: 13,
  },
  userRole: {
    color: "#9ca3af",
    fontSize: 13,
    marginTop: 4,
  },
  userActions: {
    justifyContent: "space-between",
    alignItems: "flex-end",
  },
  roleButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  roleButtonText: {
    color: "#e5e7eb",
    fontSize: 11,
  },
  deleteButton: {
    marginTop: 6,
  },
  deleteButtonText: {
    color: "#f97373",
    fontSize: 11,
  },
  emptyText: {
    color: "#6b7280",
    marginTop: 12,
    textAlign: "center",
  },
});
